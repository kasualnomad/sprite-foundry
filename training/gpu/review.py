"""Score native frame margins before any enlargement. Make matched visual review sheets."""

import argparse
import base64
import json
import io
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from prepare import digest

HERE = Path(__file__).resolve().parent
LEVELS = (0, 25, 50, 75, 100)
LABELS = dict(
    outfits=[
        "Elf mage",
        "Elf mage",
        "Knight",
        "Knight",
        "Scout",
        "Scout",
        "Noble",
        "Noble",
        "Healer",
        "Healer",
    ],
    controls=["Fox", "Wizard", "Knight", "Scout", "Healer", "Traveler", "Cat", "Aloe"],
    poses=[
        "Walk R",
        "Walk L",
        "Run R",
        "Run L",
        "Back",
        "Back",
        "Wave",
        "Wave",
        "Crouch R",
        "Crouch L",
    ],
)


def geometry(image):
    mask = image[:, :, 3] > 0
    y, x = np.where(mask)
    if not len(x):
        raise ValueError("Empty result")
    margin = min(x.min(), y.min(), 31 - x.max(), 31 - y.max())
    # Count all pixels outside the largest eight-connected component.
    rest = set((y * 34 + x).tolist())
    biggest = 0
    while rest:
        group = [rest.pop()]
        for pixel in group:
            for step in (1, -1, 34, -34, 33, -33, 35, -35):
                neighbor = pixel + step
                if neighbor in rest:
                    rest.remove(neighbor)
                    group.append(neighbor)
        biggest = max(biggest, len(group))
    return dict(margin=int(margin), area=len(x), detached=len(x) - biggest)


def samples(folder, cases):
    info = json.loads((folder / "sweep.json").read_bytes())
    if (
        info["cases"] != digest(HERE / "review.json")
        or json.loads((folder / "cases.json").read_bytes()) != cases
    ):
        raise ValueError("Prompts or seeds changed")
    levels = []
    for level in LEVELS:
        file = folder / f"{level}.rgba"
        if digest(file) != info["hashes"][str(level)]:
            raise ValueError("Changed raw result")
        levels.append(base64.b64encode(file.read_bytes()).decode())
    prompts = sum(cases.values(), [])
    return finish(prompts, levels)


def finish(prompts, levels, keep_mask=False):
    data = json.dumps(dict(cases=prompts, levels=levels, keepMask=keep_mask)).encode()
    output = subprocess.run(
        ["node", HERE / "finish-sweep.js"], input=data, stdout=subprocess.PIPE, check=True
    )
    return np.frombuffer(output.stdout, dtype=np.uint8).reshape(
        len(levels), len(prompts), 32, 32, 4
    )


def font(size):
    for name in ("segoeui.ttf", "Arial.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default(size)


def board(dest, title, labels, variants, start, header="LoRA strength"):
    size = 112
    canvas = Image.new("RGB", (148 + size * len(labels), 86 + size * len(variants)), "#12161e")
    pen = ImageDraw.Draw(canvas)
    pen.text((20, 14), title, fill="#f8f4eb", font=font(22))
    pen.text((20, 53), header, fill="#96a8bf", font=font(15))
    for i, label in enumerate(labels):
        pen.text(
            (136 + size * i + size // 2, 62), label, anchor="mm", fill="#c4cfdf", font=font(16)
        )
    for row, (name, frames) in enumerate(variants.items()):
        y = 74 + size * row
        color = "#73e0bd" if name.startswith("Pose") else "#c8cee1"
        pen.text((20, y + size // 2), name, anchor="lm", font=font(17), fill=color)
        for i, frame in enumerate(frames[start : start + len(labels)]):
            x = 136 + size * i
            pen.rounded_rectangle((x, y, x + size - 5, y + size - 5), radius=6, fill="#2a3141")
            pic = Image.fromarray(frame).resize((96, 96), Image.Resampling.NEAREST)
            canvas.paste(pic, (x + 6, y + 6), pic)
    canvas.save(dest)


def native_png(frame):
    stream = io.BytesIO()
    Image.fromarray(frame).save(stream,format="PNG")
    return base64.b64encode(stream.getvalue()).decode("ascii")


def review(folder, previous=None):
    cases = json.loads((HERE / "review.json").read_bytes())
    new = samples(folder, cases)
    variants = {"Base": new[0]}
    if previous:
        old = samples(previous, cases)
        if not np.array_equal(old[0], new[0]):
            raise ValueError("Different base predictions")
        variants.update({f"Prior {k}%": v for k, v in zip(LEVELS[1:], old[1:])})
    variants.update(
        {f"{'Pose' if previous else 'LoRA'} {k}%": v for k, v in zip(LEVELS[1:], new[1:])}
    )
    details = {}
    for name, frames in variants.items():
        details[name] = [geometry(frame) for frame in frames]
    summaries = {}
    start = 0
    for group, items in cases.items():
        stop = start + len(items)
        board(
            folder / (group + ".png"),
            "Sprite Foundry   /   " + group.title(),
            LABELS[group],
            variants,
            start,
        )
        summaries[group] = {name: counts(metrics[start:stop]) for name, metrics in details.items()}
        start = stop
    summaries["total"] = {name: counts(metrics) for name, metrics in details.items()}
    result = dict(counts=summaries, details=details)
    (folder / "scores.json").write_bytes(json.dumps(result, indent=2).encode())
    images = {name:[native_png(frame) for frame in frames] for name,frames in variants.items()}
    packed = json.dumps(dict(**result,labels=LABELS,cases=cases,images=images),separators=(",",":"))
    html = (HERE/"viewer.html").read_text(encoding="utf8")
    (folder/"review.html").write_text(html.replace("__RESULTS__",packed.replace("<","\\u003c")),encoding="utf8")
    print(json.dumps(summaries["total"], indent=2))


def counts(cells):
    return dict(
        edge=sum(c["margin"] == 0 for c in cells),
        clear_two=sum(c["margin"] >= 2 for c in cells),
        disconnected=sum(c["detached"] > 0 for c in cells),
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--previous", type=Path)
    args = parser.parse_args()
    review(args.folder, args.previous)
