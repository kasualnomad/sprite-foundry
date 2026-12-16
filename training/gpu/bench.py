"""GPU resource benchmark. No default adapter is installed by this script."""
import argparse
import json
import math
import os
import platform
import time
from datetime import datetime
from importlib.metadata import version

import numpy as np
import psutil
import torch
import torch_directml as dml
from safetensors.torch import save_file, load_file

from characters import COUNTS
from network import SpriteTransformer
from prepare import ROOT, SOURCES, SEED, digest

BATCH = 4
LR = 0.0001


class DeviceAdamW:
    """Decoupled Adam without lerp_, which falls back to CPU on torch-directml."""
    def __init__(self, params, lr):
        self.params = list(params)
        self.lr = lr
        self.m = [torch.zeros_like(p) for p in params]
        self.v = [torch.zeros_like(p) for p in params]
        self.step_id = 0

    @torch.no_grad()
    def step(self):
        self.step_id += 1
        rate = self.lr / (1 - 0.9 ** self.step_id)
        scale = math.sqrt(1 - 0.999 ** self.step_id)
        for p, m, v in zip(self.params, self.m, self.v):
            grad = p.grad
            m.mul_(0.9).add_(grad * 0.1)
            v.mul_(0.999).add_(grad.square() * 0.001)
            p.mul_(1 - self.lr * 0.01)
            p.sub_(rate * m / (v.sqrt() / scale + 1e-8))


def gpu(name):
    names = [dml.device_name(i).rstrip(chr(0)) for i in range(dml.device_count())]
    matches = [i for i, label in enumerate(names) if label == name]
    if len(matches) != 1:
        raise RuntimeError(f"Select one GPU by exact name. Detected {names}")
    return matches[0], dml.device(matches[0])


class Workload:
    def __init__(self, job=None):
        folder = job or ROOT
        self.cache = job/"cache" if job else ROOT
        self.key = digest(folder / "workload.json")
        self.rows = json.loads((folder / "workload.json").read_text())
        self.encoding = json.loads((self.cache / "captions.json").read_text())
        if self.encoding["sha256"] != self.key:
            raise ValueError("Regenerate caption features for this workload")
        self.splits = {}
        counts = COUNTS if job else {"train":500, "val":50}
        if len(self.rows) != sum(counts.values()):
            raise ValueError("Unexpected workload size")
        for split, count in counts.items():
            ids = [k for k,r in enumerate(self.rows) if r["split"] == split]
            if len(ids) != count:
                raise ValueError("Incomplete split")
            self.splits[split] = np.array(ids)
        self.pixels = np.load(self.cache / "pixels.npy", allow_pickle=False)
        self.features = np.memmap(self.cache / "captions.f32", mode="r", dtype="<f4",
                                  shape=(len(self.rows), 96*2049))

    def caption(self, ids, device):
        data = torch.from_numpy(self.features[ids]).to(device)
        return data[:, :96*2048].reshape(-1,96,2048), data[:, -96:]

    def batch(self, ids, rng, device, train):
        clean = torch.from_numpy(self.pixels[ids]).reshape(-1,1024,4).float()/127.5-1
        noise = torch.randn(clean.shape, generator=rng)
        times = torch.randn(len(ids), generator=rng).sigmoid()
        drop = (torch.rand((len(ids),1,1),generator=rng)<(0.1 if train else 0)).float()
        features, mask = self.caption(ids, device)
        target = noise-clean
        x = clean+times[:,None,None]*target
        return (x.to(device),times,features,mask,drop.to(device)),target.to(device)


@torch.no_grad()
def parity(net, data):
    pair = torch.from_numpy(np.fromfile(data.cache/"parity.f32", "<f4")).reshape(2,1,1024,4)
    pred = net(pair[0].to(net.device),torch.tensor([0.45]), *data.caption([0],net.device),
               torch.zeros(1,1,1,device=net.device)).cpu()
    error = (pred-pair[1]).abs()
    if not torch.isfinite(error).all() or error.max() > 0.01:
        raise RuntimeError("Failed comparison with the unmodified ONNX sampler")
    return {"mae": error.mean().item(), "max": error.max().item()}


def slices(inputs, target, microbatch):
    for i in range(0, len(target), microbatch):
        yield tuple(t[i:i+microbatch].contiguous() for t in inputs), target[i:i+microbatch]


@torch.no_grad()
def evaluate(net, data, microbatch):
    # Exactly the same diffusion noise and time per validation sprite on every pass.
    rng = torch.Generator().manual_seed(SEED+1)
    errors = []
    ids = data.splits["val"]
    for start in range(0,len(ids),BATCH):
        inputs, target = data.batch(ids[start:start+BATCH],rng,net.device,False)
        for block, truth in slices(inputs, target, microbatch):
            errors.extend((net(*block)-truth).square().mean((1,2)).cpu().tolist())
    if not all(map(math.isfinite,errors)):
        raise RuntimeError("Nonfinite validation error")
    return float(np.mean(errors))


def report(path, stats):
    temp = path.with_suffix(".part")
    temp.write_text(json.dumps(stats,indent=2,allow_nan=False),encoding="utf8")
    temp.replace(path)


def run(name, epochs, microbatch, stock, job=None):
    start = time.perf_counter()
    idx, device = gpu(name)
    torch.manual_seed(SEED)
    torch.set_num_threads(4)
    data = Workload(job)
    base = ROOT / "base.safetensors"
    if digest(base) != SOURCES[base.name]:
        raise ValueError("Base weights failed SHA-256 check")
    folder = job or ROOT / "runs" / (datetime.now().strftime("%Y%m%d-%H%M%S-")+str(os.getpid()))
    if job is None:
        folder.mkdir(parents=True)
    elif (job/"run.json").exists():
        raise FileExistsError("Use a fresh directory for each run")
    print("Run",folder.name,"pid",os.getpid(),"device",name,device,flush=True)
    net = SpriteTransformer(base, device, layers=4, rank=4)
    test = parity(net,data)
    params = list(net.parameters())
    if any(p.device != device for p in params):
        raise RuntimeError("Adapter on wrong device")
    count = sum(p.numel() for p in params)
    opt = (torch.optim.AdamW(params, lr=LR, weight_decay=0.01, foreach=False)
           if stock else DeviceAdamW(params, LR))
    print("Parity",test,"trainable",count,flush=True)
    baseline = evaluate(net,data,microbatch)
    print("Validation baseline",baseline,flush=True)
    result = dict(device=name,index=idx,python=platform.python_version(),torch=torch.__version__,
                  directml=version("torch-directml"),pid=os.getpid(),batch=BATCH,lr=LR,
                  microbatch=microbatch,optimizer=type(opt).__name__,seed=SEED,
                  dataset="characters" if job else "icons", workload=data.key,
                  rows=len(data.splits["train"]), validation_rows=len(data.splits["val"]),trainable=count,
                  parity=test,validation_before=baseline,caption_seconds=data.encoding["seconds"],
                  setup_and_validation_s=time.perf_counter()-start, epochs=[])
    report(folder/"run.json",result)
    for epoch in range(epochs):
        rng = torch.Generator().manual_seed(SEED+5+epoch)
        order = np.random.default_rng(SEED+epoch).permutation(data.splits["train"])
        durations, errors, live = [], [], []
        start_epoch = time.perf_counter()
        for step in range(0,len(order),BATCH):
            tick = time.perf_counter()
            ids = order[step:step+BATCH]
            inputs, target = data.batch(ids,rng,device,True)
            net.zero_grad(set_to_none=True)
            losses = []
            for block, truth in slices(inputs, target, microbatch):
                pred = net(*block)
                loss = (pred-truth).square().mean() * (len(truth)/len(ids))
                if step % 40 == 0 and not losses:
                    live.append(sum(dml.gpu_memory(idx)))
                loss.backward()
                # Finish this backward pass before scheduling the next sprite.
                params[0].grad[0,0].cpu().item()
                losses.append(loss.detach())
            loss = sum(losses[1:], losses[0])
            if step == 0 and any(p.grad is None or p.grad.device != device for p in params):
                raise RuntimeError("Missing GPU gradient")
            opt.step()
            # Copy both loss and an updated coefficient after each step to fence GPU work.
            mse, sample = torch.stack((loss.detach(),params[-1].detach()[0,0])).cpu().tolist()
            if not math.isfinite(mse+sample):
                raise RuntimeError(f"Nonfinite update at {step}")
            errors.append(mse)
            durations.append(time.perf_counter()-tick)
            if len(errors)%25 == 0:
                print(f"Epoch {epoch+1} {step+BATCH}/{len(order)}, MSE {np.mean(errors):.6f}, "
                      f"{(step+BATCH)/sum(durations):.2f} sprites/s",flush=True)
        elapsed = time.perf_counter()-start_epoch
        validation = evaluate(net,data,microbatch)
        tensors = {key:v.detach().cpu().contiguous() for key,v in net.adapters.named_parameters()}
        if not all(torch.isfinite(v).all() for v in tensors.values()):
            raise RuntimeError("Invalid checkpoint")
        updated = sum(int(v.abs().max()>0) for k,v in tensors.items() if k.endswith(".b"))
        if updated != 8:
            raise RuntimeError("Not all eight projections updated")
        checkpoint = folder / f"epoch-{epoch+1}.safetensors"
        save_file(tensors,checkpoint,metadata={"base":SOURCES[base.name],"workload":data.key,
                                              "blocks":"20-23","rank":"4"})
        saved = load_file(checkpoint)
        if any(not torch.equal(saved[k],v) for k,v in tensors.items()):
            raise RuntimeError("Checkpoint round-trip failed")
        row = dict(epoch=epoch+1,seconds=elapsed,steps=len(errors),sprites_per_s=len(order)/elapsed,
                   median_step_s=float(np.median(durations)),p95_step_s=float(np.percentile(durations,95)),
                   train_mse=float(np.mean(errors)),validation_mse=validation,
                   sampled_dml_mb=max(live),updated_projections=updated,
                   checkpoint=checkpoint.name,sha256=digest(checkpoint))
        result["epochs"].append(row)
        result["peak_working_set_bytes"] = psutil.Process().memory_info().peak_wset
        result["elapsed_s"] = time.perf_counter()-start
        report(folder/"run.json",result)
        print(json.dumps(row),flush=True)
    print("Completed",folder.name,flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--device",default="AMD Radeon RX 7900 XT")
    parser.add_argument("--epochs",type=int,choices=range(1,11),default=1)
    parser.add_argument("--microbatch",type=int,choices=(1,2,4),default=1)
    parser.add_argument("--stock-adam",action="store_true")
    options = parser.parse_args()
    run(options.device,options.epochs,options.microbatch,options.stock_adam)
