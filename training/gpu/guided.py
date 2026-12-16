"""Render a guided 32 px PNG or a strip of character poses on the research GPU."""

import argparse
import json
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from safetensors.torch import load_file

from bench import gpu, report
from compare import encode, predict, scaled, verified_adapter
from guide import Guide, finalize, fidelity
from network import SpriteTransformer
from poses import COLORS, FACES
from prepare import ROOT, digest
from review import geometry
from rig import PRESETS, COATS, preset


def options(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("job", type=Path, help="Validated adapter folder")
    p.add_argument("--prompt", required=True)
    p.add_argument("--strength", type=float, default=0.25, help="Adapter strength (0 to 1)")
    p.add_argument("--seed", type=int, default=317)
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument("--layout", type=Path, help="Transparent PNG with color blocking")
    source.add_argument("--silhouette", type=Path, help="PNG alpha or a grayscale mask")
    source.add_argument("--pose", choices=PRESETS)
    source.add_argument(
        "--sheet", action="store_true", help="Render one frame per preset with a shared seed"
    )
    p.add_argument("--role", choices=list(COATS))
    for key in ("coat", "accent", "hair"):
        p.add_argument("--" + key, choices=COLORS)
    p.add_argument("--skin", type=int, choices=range(len(FACES)))
    args = p.parse_args(argv)
    args.prompt = args.prompt.strip()
    if (
        not 1 <= len(args.prompt) <= 150
        or not 0 <= args.seed <= 2147483647
        or not 0 <= args.strength <= 1
    ):
        p.error("Use 1 to 150 characters, seed 0 to 2147483647, strength 0 to 1")
    spec = {
        k: v
        for k, v in vars(args).items()
        if k in ("pose", "role", "coat", "accent", "hair", "skin") and v is not None
    }
    if (args.pose or args.sheet) and not args.role:
        p.error("Set --role with --pose or --sheet")
    if spec and not (args.pose or args.sheet):
        p.error("Use character settings only with --pose or --sheet")
    return args, spec


def inputs(args, spec):
    if args.sheet:
        return {p: Guide(preset(p, **spec), "layout") for p in PRESETS}
    if spec:
        return {args.pose: Guide(preset(**spec), "layout")}
    if args.layout:
        return {"custom": Guide.read(args.layout, "layout")}
    return {"custom": Guide.read(args.silhouette, "silhouette")}


def export(folder, args, spec, guides, raw, base_hash, adapter_hash):
    mode = next(iter(guides.values())).mode
    images = np.stack([g.image for g in guides.values()])
    masks = images[:, :, :, 3] >= 128
    cases = [[args.prompt, args.seed]] * len(images)
    sprites = finalize(cases, raw, masks, images if mode == "layout" else None)
    key = "sheet" if args.sheet else "sprite"
    for name, frames in [("guide", images), ("raw", raw), (key, sprites)]:
        Image.fromarray(np.concatenate(frames, axis=1)).save(folder / (name + ".png"))
    entries = []
    if args.sheet:
        (folder / "frames").mkdir()
    for i, (name, sprite) in enumerate(zip(guides, sprites)):
        if args.sheet:
            Image.fromarray(sprite).save(folder / "frames" / (name + ".png"))
        entries.append(
            dict(
                pose=name,
                x=i * 32,
                y=0,
                width=32,
                height=32,
                raw=fidelity(raw[i], masks[i]),
                finished=geometry(sprite),
            )
        )
    report(
        folder / "recipe.json",
        dict(
            prompt=args.prompt,
            seed=args.seed,
            mode=mode,
            preset=spec,
            adapter=adapter_hash,
            strength=args.strength,
            base=base_hash,
            steps=24,
            guide=digest(folder / "guide.png"),
            frames=entries,
        ),
    )
    return {name: str(folder / (name + ".png")) for name in [key, "guide", "raw"]} | {
        "recipe": str(folder / "recipe.json")
    }


def render(args, spec):
    guides = inputs(args, spec)
    base, adapter, name = verified_adapter(args.job)
    caption = encode([args.prompt])[0]
    _, device = gpu(name)
    net = SpriteTransformer(base, device)
    net.adapters.load_state_dict(scaled(load_file(adapter), args.strength))
    raw = np.stack(
        [predict(net, caption, args.seed, g).reshape(32, 32, 4) for g in guides.values()]
    )
    folder = Path(tempfile.mkdtemp(prefix="guided-", dir=ROOT / "runs"))
    return export(folder, args, spec, guides, raw, digest(base), digest(adapter))


if __name__ == "__main__":
    print(json.dumps(render(*options())))
