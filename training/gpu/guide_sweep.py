"""Compare text, outline, and color layout on the same prompt and noise."""

import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from safetensors.torch import load_file

from bench import gpu, report
from compare import HERE, encode, predict, scaled, verified_adapter
from guide import Guide
from network import SpriteTransformer
from prepare import ROOT, digest
from rig import preset


def review_guides():
    return [
        preset("walk-right", "scout", "green"),
        preset("walk-left", "knight", "blue", accent="red"),
        preset("run-right", "wizard", "purple"),
        preset("run-left", "scout", "red", accent="gold"),
        preset("back", "healer", "teal"),
        preset("back", "knight", "silver", accent="red"),
        preset("wave", "noble", "purple", accent="blue"),
        preset("wave", "wizard", "blue", hair="white"),
        preset("crouch-right", "scout", "green", accent="red"),
        preset("crouch-left", "healer", "white", hair="red", accent="teal"),
    ]


def run(job):
    base, adapter, name = verified_adapter(job)
    prompts = json.loads((HERE / "review.json").read_bytes())["poses"]
    guides = review_guides()
    if len(guides) != len(prompts):
        raise ValueError("Missing guides")
    cases = [[p, s + offset] for offset in (0, 10000, 20000) for p, s in prompts]
    folder = Path(tempfile.mkdtemp(prefix="guidance-", dir=ROOT / "runs"))
    print(folder, flush=True)
    report(folder / "cases.json", cases)
    np.stack(guides).tofile(folder / "guides.rgba")
    caps = encode([p for p, _ in prompts])
    _, device = gpu(name)
    net = SpriteTransformer(base, device)
    net.adapters.load_state_dict(scaled(load_file(adapter), 0.25))
    hashes = {k: digest(folder / k) for k in ["cases.json", "guides.rgba"]}
    for mode in ("layout", "text", "silhouette"):
        results = []
        for i, (_, seed) in enumerate(cases):
            j = i % len(prompts)
            guide = None if mode == "text" else Guide(guides[j], mode)
            results.append(predict(net, caps[j], seed, guide))
            if (i + 1) % 5 == 0:
                print(mode, i + 1, "of", len(cases), flush=True)
        path = folder / (mode + ".rgba")
        np.stack(results).tofile(path)
        hashes[path.name] = digest(path)
    report(
        folder / "run.json",
        dict(
            device=name,
            base=digest(base),
            adapter=digest(adapter),
            strength=0.25,
            steps=24,
            hashes=hashes,
        ),
    )
    return folder


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("job", type=Path)
    run(parser.parse_args().job)
