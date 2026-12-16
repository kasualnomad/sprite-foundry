"""Paired strength sweep with a fixed set of prompts and seeds."""

import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file

from bench import gpu, report
from compare import HERE, encode, predict, scaled, verified_adapter
from network import SpriteTransformer
from prepare import ROOT, digest

CASES = HERE / "review.json"
LEVELS = (0, 25, 50, 75, 100)


@torch.no_grad()
def sweep(job, previous=None):
    base, checkpoint, name = verified_adapter(job)
    ref = None
    if previous:
        ref = json.loads((previous / "sweep.json").read_bytes())
        if (
            ref["cases"] != digest(CASES)
            or ref["base"] != digest(base)
            or ref["hashes"]["0"] != digest(previous / "0.rgba")
        ):
            raise ValueError("Control samples do not match this experiment")
    cases = json.loads(CASES.read_bytes())
    pairs = [pair for group in cases.values() for pair in group]
    features = encode([p for p, _ in pairs])
    _, device = gpu(name)
    net = SpriteTransformer(base, device)
    weights = load_file(checkpoint)
    folder = Path(tempfile.mkdtemp(prefix="review-", dir=ROOT / "runs"))
    print("Review", folder, flush=True)
    hashes = {}
    report(folder / "cases.json", cases)
    for level in LEVELS:
        target = folder / f"{level}.rgba"
        if ref and level == 0:
            target.write_bytes((previous / "0.rgba").read_bytes())
        else:
            net.adapters.load_state_dict(scaled(weights, level / 100))
            frames = []
            for index, (_, seed) in enumerate(pairs):
                frames.append(predict(net, features[index], seed))
                if (index + 1) % 5 == 0:
                    print(level, index + 1, "of", len(pairs), flush=True)
            np.stack(frames).tofile(target)
        hashes[str(level)] = digest(target)
        print("Completed", level, flush=True)
    report(
        folder / "sweep.json",
        dict(
            cases=digest(CASES),
            base=digest(base),
            adapter=digest(checkpoint),
            hashes=hashes,
            device=name,
        ),
    )
    return folder


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("job", type=Path)
    parser.add_argument("--control", type=Path)
    args = parser.parse_args()
    sweep(args.job, args.control)
