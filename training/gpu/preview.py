"""Compare matched seeds before and after fitting the four-block adapter."""
import argparse
import json
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file

from bench import gpu, Workload
from network import SpriteTransformer
from prepare import ROOT, SOURCES, digest


@torch.no_grad()
def preview(directory):
    info = json.loads((directory / "run.json").read_text())
    epoch = info["epochs"][-1]
    checkpoint = directory / epoch["checkpoint"]
    weights = ROOT / "base.safetensors"
    data = Workload()
    if (info["workload"] != data.key or digest(checkpoint) != epoch["sha256"]
            or digest(weights) != SOURCES[weights.name]):
        raise ValueError("Run inputs or checkpoint changed")
    _, device = gpu(info["device"])
    net = SpriteTransformer(weights, device)
    prompts = []
    drop = torch.tensor([0.,1.]).reshape(2,1,1).to(device)
    for variant in ("base", "adapter"):
        if variant == "adapter":
            net.adapters.load_state_dict(load_file(checkpoint))
        images = []
        for i in data.splits["val"][::10]:
            rng = torch.Generator().manual_seed(4511+int(i))
            x = torch.randn(1,1024,4,generator=rng).to(device)
            features, mask = data.caption([i,i], device)
            for step in range(24):
                t = torch.full((2,),1-step/24)
                vel = net(x.repeat(2,1,1),t,features,mask,drop)
                x -= (3*vel[:1]-2*vel[1:])/24
                x[0,0,0].cpu().item()
            if variant == "base":
                prompts.append(data.rows[i]["prompt"])
            image = np.clip((x.cpu().numpy()+1)*127.5,0,255)
            images.append(np.rint(image).astype(np.uint8))
            print(variant,data.rows[i]["prompt"],flush=True)
        np.stack(images).tofile(directory / (variant+".rgba"))
    (directory / "prompts.json").write_text(json.dumps(prompts),encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    preview(parser.parse_args().directory)
