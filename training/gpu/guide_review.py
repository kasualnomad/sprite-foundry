"""Rebuild the paired guidance study offline from the raw frames."""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

from guide import finalize, fidelity
from prepare import digest
from review import HERE, LABELS, board, counts, geometry, native_png

MODES = {
    "text": "Text only",
    "silhouette": "Outline",
    "guides": "Input layout",
    "layout": "Pose + color",
}


def review(folder):
    info = json.loads((folder / "run.json").read_bytes())
    for key in ["cases.json", *(k + ".rgba" for k in MODES)]:
        if info["hashes"][key] != digest(folder / key):
            raise ValueError("Changed inputs or samples")
    cases = json.loads((folder / "cases.json").read_bytes())
    labels = LABELS["poses"]
    n = len(labels)
    groups = {f"set{i + 1}": cases[i * n : i * n + n] for i in range(3)}

    def frames(name):
        raw = np.fromfile(folder / (name + ".rgba"), dtype="uint8")
        return raw.reshape(n if name == "guides" else len(cases), 32, 32, 4)

    guides = np.tile(frames("guides"), (len(groups), 1, 1, 1))
    targets = guides[:, :, :, 3] >= 128
    guides[~targets] = 0
    details, totals, variants = {}, {}, {}
    for key, name in MODES.items():
        if key == "guides":
            variants[name] = guides
            details[name] = [geometry(pic) for pic in guides]
            totals[name] = counts(details[name])
            continue
        raw = frames(key)
        pics = finalize(
            cases, raw, None if key == "text" else targets, guides if key == "layout" else None
        )
        variants[name] = pics
        rows = [
            dict(**geometry(pic), **fidelity(pred, target))
            for pic, pred, target in zip(pics, raw, targets)
        ]
        details[name] = rows
        totals[name] = dict(
            **counts(rows),
            raw_exact=sum(r["mismatched"] == 0 for r in rows),
            raw_mean_iou=float(np.mean([r["iou"] for r in rows])),
            raw_mismatched=sum(r["mismatched"] for r in rows),
        )
    for i, key in enumerate(groups):
        board(
            folder / (key + ".png"),
            f"Sprite Foundry   /   Pose guidance    •    Seed set {i + 1}",
            labels,
            variants,
            n * i,
            header="Source",
        )
    # Align seed variations vertically for checking consistency and picking frames.
    colors = variants[MODES["layout"]]
    board(
        folder / "consistency.png",
        "Sprite Foundry   /   One layout, three seeds",
        labels,
        {
            "Input layout": guides[:n],
            **{f"Seed set {i + 1}": colors[n * i : n * i + n] for i in range(len(groups))},
        },
        0,
        header="Source",
    )
    for key, name in MODES.items():
        target = folder / key
        target.mkdir(exist_ok=True)
        for i, (frame, (_, seed)) in enumerate(zip(variants[name], cases)):
            if key == "guides" and i >= n:
                break
            suffix = "" if key == "guides" else "-" + str(seed)
            Image.fromarray(frame).save(target / f"{i % n + 1:02d}{suffix}.png")
    result = dict(counts=dict(total=totals), details=details)
    (folder / "scores.json").write_text(json.dumps(result, indent=2), encoding="utf8")
    imgs = {name: [native_png(pic) for pic in pics] for name, pics in variants.items()}
    packed = json.dumps(
        dict(
            **result, cases=groups, labels={k: labels for k in groups}, images=imgs, guidance=True
        ),
        separators=(",", ":"),
    )
    html = (HERE / "viewer.html").read_text(encoding="utf8")
    (folder / "review.html").write_text(
        html.replace("__RESULTS__", packed.replace("<", "\\u003c")), encoding="utf8"
    )
    print(json.dumps(totals, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    review(parser.parse_args().folder)
