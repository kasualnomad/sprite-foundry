"""Compare matched seeds before and after fitting the four-block adapter."""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file

from bench import gpu, Workload, evaluate, report
from network import SpriteTransformer
from prepare import ROOT, SOURCES, digest
from train import preview_indices


@torch.no_grad()
def sample(net, features, mask, seed, guide=None):
    device = net.device
    drop = torch.tensor([0.0, 1.0]).reshape(2, 1, 1).to(device)
    rng = torch.Generator().manual_seed(seed)
    x = torch.randn(1, 1024, 4, generator=rng).to(device)
    if guide is not None:
        project = guide.bind(x.clone())
    for step in range(24):
        if guide is not None and step:
            x = project(x, step / 24)
        t = torch.full((2,), 1 - step / 24)
        vel = net(x.repeat(2, 1, 1), t, features, mask, drop)
        x -= (3 * vel[:1] - 2 * vel[1:]) / 24
        x[0, 0, 0].cpu().item()
    pixels = x.cpu().numpy()
    if not np.isfinite(pixels).all():
        raise ValueError("Invalid preview")
    return np.rint(np.clip((pixels + 1) * 127.5, 0, 255)).astype(np.uint8)


@torch.no_grad()
def preview(directory):
    info = json.loads((directory / "run.json").read_text())
    epoch = info["epochs"][-1]
    checkpoint = directory / epoch["checkpoint"]
    weights = ROOT / "base.safetensors"
    characters = info.get("dataset") == "characters"
    data = Workload(directory if characters else None)
    val = data.splits["val"]
    ids = val[list(preview_indices([data.rows[i] for i in val]))] if characters else val[::10]
    if (
        info["workload"] != data.key
        or digest(checkpoint) != epoch["sha256"]
        or digest(weights) != SOURCES[weights.name]
    ):
        raise ValueError("Run inputs or checkpoint changed")
    _, device = gpu(info["device"])
    net = SpriteTransformer(weights, device)
    prompts = []
    for variant in ("base", "adapter"):
        if variant == "adapter":
            net.adapters.load_state_dict(load_file(checkpoint))
            if characters:
                # Replay the holdout with the saved weights in a fresh process.
                score = evaluate(net, data, info["microbatch"])
                if abs(score - epoch["validation_mse"]) > 1e-6:
                    raise ValueError("Saved adapter failed validation replay")
                report(
                    directory / "replay.json",
                    dict(
                        sha256=epoch["sha256"],
                        validation_mse=score,
                        rows=len(data.splits["val"]),
                        seeds=[4511 + int(i) for i in ids],
                    ),
                )
        images = []
        for i in ids:
            features, mask = data.caption([i, i], device)
            if variant == "base":
                prompts.append(data.rows[i]["prompt"])
            images.append(sample(net, features, mask, 4511 + int(i)))
            print(variant, data.rows[i]["prompt"], flush=True)
        np.stack(images).tofile(directory / (variant + ".rgba"))
    (directory / "prompts.json").write_text(json.dumps(prompts), encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    preview(parser.parse_args().directory)
