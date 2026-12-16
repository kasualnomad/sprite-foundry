"""Check a validated adapter with fresh prompts, even after removing the training inputs."""

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file

from bench import gpu, report
from network import SpriteTransformer
from prepare import ROOT, SOURCES, digest
from preview import sample

HERE = Path(__file__).resolve().parent


@torch.no_grad()
def compare(job, prompts, seed):
    if not 1 <= len(prompts) <= 10 or any(not 1 <= len(s.strip()) <= 150 for s in prompts):
        raise ValueError("Use 1 to 10 prompts, each up to 150 characters")
    info = json.loads((job / "run.json").read_bytes())
    verified = json.loads((job / "validation.json").read_bytes())
    adapter = job / "epoch-1.safetensors"
    base = ROOT / "base.safetensors"
    if (
        verified["status"] != "passed"
        or digest(adapter) != verified["checkpoint"]
        or digest(base) != SOURCES[base.name]
    ):
        raise ValueError("Expected a verified adapter and its original base")
    result = subprocess.run(
        ["node", HERE / "prompts.js"],
        input=json.dumps(prompts).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    captions = np.frombuffer(result.stdout, dtype="<f4").reshape(len(prompts), 96 * 2049)
    _, device = gpu(info["device"])
    net = SpriteTransformer(base, device)
    seeds = [seed + i for i in range(len(prompts))]
    dest = Path(tempfile.mkdtemp(prefix="comparison-", dir=job))
    report(dest / "prompts.json", prompts)
    report(dest / "replay.json", dict(seeds=seeds, sha256=verified["checkpoint"]))
    for variant in ("base", "adapter"):
        if variant == "adapter":
            net.adapters.load_state_dict(load_file(adapter))
        images = []
        for caption, key in zip(captions, seeds):
            pair = torch.tensor(caption).repeat(2, 1).to(device)
            features = pair[:, : 96 * 2048].contiguous().reshape(2, 96, 2048)
            mask = pair[:, 96 * 2048 :].contiguous()
            images.append(sample(net, features, mask, key))
        np.stack(images).tofile(dest / (variant + ".rgba"))
    subprocess.run(["node", HERE / "preview.js", dest], check=True)
    print(dest / "comparison.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--seed", type=int, default=317)
    parser.add_argument("--prompt", action="append", required=True)
    args = parser.parse_args()
    compare(args.directory, args.prompt, args.seed)
