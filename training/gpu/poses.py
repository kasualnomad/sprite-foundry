"""Native 32 px character drawings for the second training experiment.

All parts use integer coordinates relative to the shoulders. Draw in a larger
scratch space and reject oversized silhouettes before placing any pixels.
"""

import hashlib
import json
import random
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from prepare import SEED, digest

ROLES = ("wizard", "knight", "scout", "noble", "healer")
POSES = (
    "standing facing forward",
    "waving",
    "back view",
    "jumping",
    "walking right",
    "walking left",
    "running right",
    "running left",
    "crouching facing right",
    "crouching facing left",
)
# Deep shade, shadow, local color, top light.
RAMPS = {
    "teal": "16344b 1e6472 28a497 8ce1bc",
    "green": "233f40 376348 69a34a c2df77",
    "blue": "24305e 34569b 4e8ed3 90d5ff",
    "red": "5d253d 9e3546 df5049 ff9271",
    "purple": "412858 63439a 9567c4 d7a2e9",
    "gold": "783844 b65e36 efab44 ffe88d",
    "white": "554b72 9286a0 d9d5da fff6dc",
    "silver": "343453 576081 98afc6 e3f3f2",
    "brown": "482337 7a3c37 b8653d ecaa62",
    "black": "1f1b35 34304e 52486b 82759b",
    "pink": "722a58 b04b72 e7809a ffd5bf",
}
COLORS = tuple(RAMPS)
HATS = {
    "wizard": ("wizard hat", "hood", "turban"),
    "knight": ("plumed helmet", "winged helmet", "open helmet"),
    "scout": ("hood", "feather cap", "headband"),
    "noble": ("crown", "tiara", "beret"),
    "healer": ("hood", "herbalist cap", "headband"),
}
GEAR = {
    "wizard": ("orb", "wooden staff", "book", "lantern"),
    "knight": ("round shield", "kite shield", "lantern"),
    "scout": ("satchel", "lantern", "green leaf", "scroll"),
    "noble": ("rose", "book", "orb", "scroll"),
    "healer": ("green leaf", "book", "lantern", "wooden staff"),
}


def ramp(hexes):
    return tuple(tuple(bytes.fromhex(c)) + (255,) for c in hexes.split())


PALETTE = {key: ramp(val) for key, val in RAMPS.items()}
INK = (31, 23, 44, 255)
GOLD = PALETTE["gold"]
BOOT = PALETTE["brown"]
WHITE = PALETTE["white"][-1]
FACES = [
    ramp(s)
    for s in (
        "71383c bd6454 f2a772 ffddaa",
        "562840 924444 d97a51 f9b274",
        "402336 683340 9e4c3e d88056",
        "784354 d1806c f5bc94 ffe6c8",
    )
]


def draw(spec, rng):
    role, pose, hat, gear = (spec[k] for k in ("category", "pose", "hat", "gear"))
    main, trim, hair = (PALETTE[spec[k]] for k in ("coat", "accent", "hair"))
    skin = rng.choice(FACES)
    side = pose.endswith(("right", "left"))
    run, low = pose.startswith("running"), pose.startswith("crouching")
    back, jump, wave = pose == "back view", pose == "jumping", pose == "waving"
    left = pose.endswith("left")
    elf, beard = spec["folk"] == "elf", spec["folk"] == "dwarf"
    canvas = Image.new("RGBA", (52, 52))
    pen = ImageDraw.Draw(canvas)

    def rect(x, y, r, b, c):
        pen.rectangle((26 + x, 26 + y, 26 + r, 26 + b), c)

    def dot(x, y, c):
        pen.point((26 + x, 26 + y), c)

    def poly(points, c):
        pen.polygon([(26 + x, 26 + y) for x, y in points], c)

    def disc(x, y, rx, ry, c):
        pen.ellipse((26 + x - rx, 26 + y - ry, 26 + x + rx, 26 + y + ry), c)

    def limb(path, cloth):
        for w, c in ((5, INK), (3, cloth[1])):
            pen.line([(26 + x, 26 + y) for x, y in path], c, width=w, joint="curve")
        x, y = path[1]
        rect(x - 1, y - 1, x + 1, y - 1, cloth[2])

    # Legs bend at knees. The far foot trails off the ground in a run.
    length = rng.choice((9, 10, 11)) - int(beard)
    stance = rng.choice((2, 3, 4))
    reach = rng.choice((4, 5, 6))
    if low:
        legs = [(-3, 6, -4, 7), (4, 4, 4, 7)]
    elif side:
        legs = [(-3, 7, -reach, length - (3 if run else 1)), (reach - 1, 6, reach, length)]
    elif jump:
        legs = [(-4, 6, -5, 7), (4, 6, 3, 8)]
    else:
        legs = [(-stance, 7, -stance, length), (stance, 7, stance, length)]
    for i, (k, j, x, y) in enumerate(legs):
        limb([(-1 if not i else 1, 4), (k, j), (x, y - 1)], PALETTE["black"])
        toe = 1 if side or i else -1
        rect(x - 1, y - 2, x + 1, y, BOOT[0])
        rect(min(x - 1, x + 2 * toe), y - 1, max(x + 1, x + 2 * toe), y, BOOT[1 + i])
        rect(x - 1, y - 2, x + 1, y - 2, BOOT[2])
        rect(x - 1, y + 1, x + 1 + int(toe > 0), y + 1, INK)
        dot(x + toe, y - 1, BOOT[3])
    h = (2 if run or low else 1) if side else rng.choice((-1, 0, 0, 1))
    hem = 4 if low else rng.choice((5, 6, 7))
    wide = rng.choice((3, 4)) + int(not side)
    # Cape and scarf have distinct folds and fall away from the travel direction.
    flow = rng.randint(7, 10)
    if run or jump or rng.random() < 0.55:
        end = rng.randint(-2, 2) if run or jump else rng.randint(4, 7)
        poly(
            [(-1, 0), (-5, 0), (-flow, end - 1), (-flow + 2, end), (-flow + 1, end + 2), (-3, 3)],
            trim[0],
        )
        poly([(-2, 0), (-flow + 1, end - 1), (-flow + 3, end), (-4, 2)], trim[2])
    if side:
        limb([(h + 1, 1), (4, 3), (7, 1 if run else 3)], main)
    poly(
        [(h - 3, 0), (h + 3, 0), (wide - 1, 3), (wide, hem), (-wide, hem), (-wide + 1, 3)], main[0]
    )
    rect(-wide + 1, 1, wide - 1, hem - 1, main[1])
    rect(-wide + 2, 1, wide - 2, hem - 2, main[2])
    rect(-wide + 1, hem - 1, wide - 1, hem - 1, trim[2] if role == "noble" else main[2])
    if role == "knight":
        rect(-3, 1, 3, 3, main[3])
        rect(-2, 2, 3, 3, main[2])
    rect(-wide + 1, 3, wide - 1, 4, BOOT[0])
    rect(-wide + 1, 3, wide - 2, 3, BOOT[1])
    rect(h, 3, h + 1, 4, GOLD[2])
    dot(h, 3, WHITE)
    if back or side and rng.random() < 0.65:
        x = 0 if back else -4
        rect(x - 3, 0, x + 3, 5, INK)
        rect(x - 2, 0, x + 2, 4, BOOT[1])
        rect(x - 2, 1, x + 2, 2, BOOT[2])
        dot(x, 3, GOLD[3])
    # Head silhouette, long or tied hair and a separate profile face.
    x = h
    y = -5
    w = rng.choice((4, 5, 5, 6))
    if spec["haircut"] == "ponytail":
        disc(x - w, -6, 3, 3, hair[1])
        poly([(x - w, -7), (x - w - 4, -4), (x - w - 4, 0), (x - w - 2, -2)], hair[2])
        rect(x - w, -7, x - w, -5, trim[2])
    if spec["haircut"] == "long":
        rect(x - w, -6, x + w, -1 if side else 1, hair[0])
        rect(x - w, -5, x - w + 1, 1, hair[2])
    disc(x, y, w + 1, 5, hair[0])
    disc(x, y - 1, w + 1, 4, hair[2])
    if not back:
        a, b = (x + 1, x + w + 1) if side else (x - w + 1, x + w - 1)
        rect(a, -6, b, -2, skin[2])
        rect(a + 1, -5, b, -2, skin[3])
        rect(a + 1, -1, b - 1, -1, skin[2])
        eyes = [b - 1] if side else [x - 2, x + 2]
        for ex in eyes:
            rect(ex, -5, ex, -3, INK)
            dot(ex, -5, hair[0])
            dot(ex - 1, -2, skin[1])
        if side:
            dot(b + 1, -3, skin[2])
        if beard:
            rect(a, -2, b, 0, hair[1])
            rect(a + 1, -2, b - 1, 1, hair[2])
            rect(a + 2, -2, b - 2, -2, skin[1])
        for e in [-1] if side else [-1, 1]:
            ear = x if side else x + e * w
            if elf:
                poly([(ear, -5), (ear + e * 3, -6), (ear + e, -3), (ear, -3)], skin[2])
                dot(ear + e, -5, skin[3])
            else:
                rect(ear, -4, ear, -3, skin[2])
        rect(a, -7, b, -6, hair[1])
        rect(a + 1, -7, a + 2, -5, hair[2])
    else:
        rect(x - w + 2, -4, x + w - 1, -2, hair[1])
        rect(x - w + 1, -6, x - w + 2, -4, hair[3])
    under_hat = canvas.copy()
    if hat == "wizard hat":
        tip = rng.randint(-7, 1)
        poly(
            [(x - 5, -7), (x - 3, -11), (tip, -13), (tip - 2, -11), (x + 2, -11), (x + 5, -7)],
            main[1],
        )
        poly([(x - 4, -8), (x - 3, -11), (tip, -13), (x + 1, -11), (x + 2, -8)], main[2])
        rect(x - 5, -9, x + 4, -8, trim[1])
        rect(x - 1, -9, x, -8, GOLD[3])
        disc(x, -7, w + 3, 1, main[0])
        rect(x - w - 1, -8, x + w, -7, main[2])
        rect(x - w, -8, x - 1, -8, main[3])
    elif "helmet" in hat or hat == "hood":
        disc(x, -7, w + 1, 4, main[1])
        disc(x - 1, -8, w, 3, main[2])
        rect(x - w + 2, -10, x, -10, main[3])
        rect(x - w, -7, x + w, -7, main[0])
        rect(x - w, -7, x - w + 1, -3, main[1])
        if not side:
            rect(x + w - 1, -7, x + w, -3, main[0])
        if hat == "plumed helmet":
            poly([(x, -10), (x + 1, -13), (x - 3, -13), (x - 7, -10), (x - 4, -10)], trim[2])
            rect(x - 3, -13, x, -13, trim[3])
        if hat == "winged helmet":
            for e in [-1] if side else [-1, 1]:
                poly([(x + e * 4, -7), (x + e * 8, -11), (x + e * 7, -8), (x + e * 4, -6)], GOLD[2])
        if hat == "hood":
            poly([(x - 4, -8), (x - w - 2, -10), (x, -11)], main[2])
    elif hat in ("crown", "tiara"):
        for dx in (-4, 0, 4):
            poly([(x + dx - 1, -8), (x + dx, -11 - int(hat == "crown")), (x + dx + 1, -8)], GOLD[2])
            dot(x + dx, -11, GOLD[3])
        rect(x - 4, -9, x + 4, -8, GOLD[2])
        dot(x, -8, trim[2])
    elif hat == "headband":
        rect(x - w, -8, x + w, -7, trim[2])
        rect(x - w + 1, -8, x, -8, trim[3])
    else:
        disc(x - 1, -9, w + 1, 2, main[2])
        rect(x - w, -8, x + w, -7, main[1])
        rect(x - w, -8, x - 1, -8, main[3])
        if hat in ("feather cap", "herbalist cap"):
            n = rng.randint(6, 9)
            poly([(x - 3, -8), (x - n, -10), (x - n, -12), (x - 5, -11)], trim[3])
        if hat == "turban":
            rect(x - 1, -9, x + 1, -7, GOLD[2])
            dot(x, -8, WHITE)
    # Keep a clear visor opening, even under a low hood. Profile ears
    # sit behind the visible eye. Draw the eyes above fringe and brim.
    if not back:
        if "helmet" in hat or hat == "hood":
            c = x if side else x - w + 2
            d = x + w + 1 if side else x + w - 2
            canvas.paste(under_hat.crop((26 + c, 21, 27 + d, 25)), (26 + c, 21))
            rect(c, -6, d, -6, main[0])
        for ex in eyes:
            rect(ex, -5, ex, -3, INK)
            dot(ex, -5, WHITE)
        if side:
            dot(x + w + 2, -3, skin[2])
    rect(x - 4, 0, x + 3, 1, trim[1])
    rect(x - 3, 0, x + 2, 0, trim[3])
    dot(x + 3, 1, GOLD[2])
    # The near arm crosses the torso in profile. Hands follow their props.
    if side:
        hand_x, hand_y = rng.randint(8, 10), rng.randint(2, 5)
        limb([(h - 2, 1), (-3 if run else -2, 4), (-6 if run else 1, 2 if run else 5)], main)
    else:
        hand_x, hand_y = rng.randint(6, 9), rng.randint(2, 5)
        other = (
            (-rng.randint(8, 10), rng.randint(-5, -2))
            if wave or jump
            else (-rng.randint(5, 7), rng.randint(4, 6))
        )
        mid = (-7, 0) if wave or jump else (-5, 3)
        limb([(-3, 1), mid, other], main)
        disc(*other, 1, 1, skin[2])
        if jump:
            hand_y = -1
            hand_x += 1
        limb([(3, 1), (6, 2), (hand_x, hand_y)], main)
    x, y = hand_x, hand_y
    if gear == "lantern":
        rect(x - 1, y, x + 1, y + 2, INK)
        rect(x - 2, y + 2, x + 2, y + 6, BOOT[0])
        rect(x - 1, y + 3, x + 1, y + 5, GOLD[2])
        rect(x, y + 3, x, y + 4, WHITE)
        rect(x - 2, y + 2, x + 1, y + 2, GOLD[1])
    elif gear == "wooden staff":
        top = rng.randint(-10, -5)
        rect(x - 1, top, x, 9, BOOT[1])
        rect(x, top, x, 9, BOOT[2])
        disc(x, top, 2, 2, GOLD[1])
        disc(x, top - 1, 1, 1, trim[3])
        dot(x, top - 2, WHITE)
    elif gear == "orb":
        disc(x, y - 3, 2, 2, trim[1])
        disc(x, y - 4, 1, 1, trim[3])
        dot(x - 1, y - 4, WHITE)
    elif gear == "rose" or gear == "green leaf":
        rect(x, y - 2, x, y + 1, PALETTE["green"][1])
        poly([(x, y - 1), (x + 1, y - 4), (x + 3, y - 4), (x + 2, y - 2)], PALETTE["green"][2])
        disc(x - 1, y - 4, 2, 2, PALETTE["red" if gear == "rose" else "green"][2])
        dot(x - 2, y - 5, trim[3])
    elif gear == "scroll":
        rect(x - 1, y - 3, x + 1, y + 2, GOLD[3])
        rect(x - 1, y - 1, x + 1, y, trim[1])
    elif gear in ("book", "satchel"):
        rect(x - 2, y - 3, x + 2, y + 2, INK)
        rect(x - 1, y - 2, x + 2, y + 1, BOOT[2] if gear == "satchel" else trim[1])
        rect(x - 1, y - 2, x + 1, y - 2, BOOT[3] if gear == "satchel" else WHITE)
        dot(x, y, GOLD[3])
    else:
        if gear == "round shield":
            disc(x, y, 4, 4, INK)
            disc(x, y, 3, 3, main[3])
            disc(x, y, 2, 2, main[1])
        else:
            poly(
                [(x - 3, y - 4), (x + 3, y - 4), (x + 3, y + 1), (x, y + 5), (x - 3, y + 1)],
                GOLD[2],
            )
            poly(
                [(x - 2, y - 3), (x + 2, y - 3), (x + 2, y + 1), (x, y + 3), (x - 2, y + 1)],
                main[1],
            )
        rect(x, y - 2, x, y + 2, GOLD[3])
        rect(x - 1, y - 1, x + 1, y - 1, GOLD[2])
    if "shield" not in gear:
        rect(x - 1, y, x, y + 1, skin[2])
        dot(x, y, skin[3])

    mask = canvas.getchannel("A").filter(ImageFilter.MaxFilter(3))
    border = Image.new("RGBA", canvas.size, INK)
    border.putalpha(mask)
    border.alpha_composite(canvas)
    pic = border.crop(mask.getbbox())
    if max(pic.size) > 28:
        return None
    if left:
        pic = ImageOps.mirror(pic)
    frame = Image.new("RGBA", (32, 32))
    frame.paste(pic, ((32 - pic.width) // 2, (32 - pic.height) // 2))
    return np.asarray(frame)


def assemble():
    rng = random.Random(SEED)
    rows, pixels, masks, captions = [], [], set(), set()
    for split, n in (("val", 10), ("train", 100)):
        for role in ROLES:
            for pose in POSES:
                remaining = n
                for _ in range(5000):
                    coat, accent = rng.sample(COLORS, 2)
                    hat = rng.choice(HATS[role])
                    pair = f"{role}/{hat}/{coat}/{accent}"
                    if (int(hashlib.sha256(pair.encode()).hexdigest(), 16) % 6 == 0) != (
                        split == "val"
                    ):
                        continue
                    gear = rng.choice(GEAR[role])
                    folk = rng.choice(("human", "elf", "dwarf"))
                    hair = rng.choice(("brown", "red", "black", "white", "gold"))
                    spec = dict(
                        split=split,
                        category=role,
                        pose=pose,
                        hat=hat,
                        gear=gear,
                        folk=folk,
                        coat=coat,
                        accent=accent,
                        hair=hair,
                        haircut=rng.choice(("short", "ponytail", "long")),
                        pair=pair,
                    )
                    text = f"pixel art RPG character, {folk} {role} {pose}, {hat}, {coat} coat, {accent} scarf, holding {gear}"
                    if text in captions:
                        continue
                    a = draw(spec, rng)
                    if a is None:
                        continue
                    mask = a[:, :, 3].tobytes()
                    if mask in masks:
                        continue
                    captions.add(text)
                    masks.add(mask)
                    rows.append(
                        dict(**spec, prompt=text, hash=hashlib.sha256(a.tobytes()).hexdigest())
                    )
                    pixels.append(a)
                    remaining -= 1
                    if not remaining:
                        break
                if remaining:
                    raise ValueError((role, pose, split, remaining))
    return rows, np.stack(pixels)


def audit_poses(rows, pixels):
    expected = {
        (s, r, p): n for s, n in (("train", 100), ("val", 10)) for r in ROLES for p in POSES
    }
    if Counter((r["split"], r["category"], r["pose"]) for r in rows) != expected:
        raise ValueError("Unbalanced poses")
    a = pixels[:, :, :, 3]
    if (
        np.any(a[:, :2])
        or np.any(a[:, -2:])
        or np.any(a[:, :, :2])
        or np.any(a[:, :, -2:])
        or not np.isin(a, [0, 255]).all()
        or np.any(a.sum(axis=(1, 2)) == 0)
    ):
        raise ValueError("Invalid alpha or missing two-pixel margin")


def prepare(folder):
    rows, pixels = assemble()
    audit_poses(rows, pixels)
    np.save(folder / "cache" / "pixels.npy", pixels)
    (folder / "workload.json").write_bytes(json.dumps(rows, indent=2).encode())
    (folder / "source.json").write_bytes(
        json.dumps(
            dict(
                generator="poses.py",
                sha256=digest(Path(__file__)),
                seed=SEED,
                margin=2,
                poses=POSES,
                roles=ROLES,
            ),
            indent=2,
        ).encode()
    )
    print(
        "Prepared",
        len(rows),
        "distinct posed sprites",
        digest(folder / "workload.json"),
        flush=True,
    )
