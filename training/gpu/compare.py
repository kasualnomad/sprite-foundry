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


def scaled(weights, strength):
    """Multiply the LoRA delta once. Always start from the original CPU tensors."""
    if not 0 <= strength <= 1:
        raise ValueError("Expected strength between 0 and 1")
    return {k: (v * strength if k.endswith(".b") else v) for k, v in weights.items()}


def verified_adapter(job):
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
    return base, adapter, info["device"]


def encode(prompts):
    result = subprocess.run(
        ["node", HERE / "prompts.js"],
        input=json.dumps(prompts).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    return np.frombuffer(result.stdout, dtype="<f4").reshape(len(prompts), 96 * 2049)


def predict(net, caption, seed, guide=None):
    pair = torch.tensor(caption).repeat(2, 1).to(net.device)
    features = pair[:, : 96 * 2048].contiguous().reshape(2, 96, 2048)
    return sample(net, features, pair[:, 96 * 2048 :].contiguous(), seed, guide)


@torch.no_grad()
def compare(job, prompts, seed, strength=1.0):
    if not 1 <= len(prompts) <= 10 or any(not 1 <= len(s.strip()) <= 150 for s in prompts):
        raise ValueError("Use 1 to 10 prompts, each up to 150 characters")
    if not 0 <= seed <= 2147483648 - len(prompts) or not 0 <= strength <= 1:
        raise ValueError("Invalid seed or strength")
    base, adapter, name = verified_adapter(job)
    captions = encode(prompts)
    _, device = gpu(name)
    net = SpriteTransformer(base, device)
    seeds = [seed + i for i in range(len(prompts))]
    dest = Path(tempfile.mkdtemp(prefix="comparison-", dir=job))
    report(dest / "prompts.json", prompts)
    report(dest / "replay.json", dict(seeds=seeds, sha256=digest(adapter), strength=strength))
    for variant in ("base", "adapter"):
        if variant == "adapter":
            net.adapters.load_state_dict(scaled(load_file(adapter), strength))
        images = []
        for caption, key in zip(captions, seeds):
            images.append(predict(net, caption, key))
        np.stack(images).tofile(dest / (variant + ".rgba"))
    subprocess.run(["node", HERE / "preview.js", dest], check=True)
    print(dest / "comparison.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--seed", type=int, default=317)
    parser.add_argument("--prompt", action="append", required=True)
    parser.add_argument("--strength", type=float, default=1.0)
    args = parser.parse_args()
    compare(args.directory, args.prompt, args.seed, args.strength)
