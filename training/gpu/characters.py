"""Assemble a fixed 32px character dataset from the CC0 artist layer release."""

import hashlib
import io
import json
import random
from functools import lru_cache
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import numpy as np
from PIL import Image

from prepare import SEED, digest

REV = "a6ea1655db5c044829d9eea19a232fa6fcac87b0"
URL = f"https://codeload.github.com/crawl/tiles/zip/{REV}"
ARCHIVE = "tiles-cc0.zip"
SHA = "f84d14675e1f3550f9a09ebafd793ba0bb881277f7d4c4b90b3479f177433b57"
PREFIX = f"tiles-{REV}/releases/Nov-2015/player/"
COUNTS = {"train": 5000, "val": 500}
# Five outfit collections. Hold out entire pairs of head and body layer names.
HAIR = "hair/brown1 hair/brown2 hair/fem_black hair/fem_red hair/fem_white hair/fem_yellow hair/pigtails_brown hair/ponytail_yellow"
CROWNS = "head/crown_gold1 head/crown_gold2 head/crown_gold3 head/turban_white head/turban_purple"
HOODS = (
    "head/hood_white head/hood_green head/hood_gray head/hood_cyan head/hood_red head/hood_orange"
)
HATS = "head/wizard_blackgold head/wizard_blackred head/wizard_blue head/wizard_bluegreen head/wizard_brown head/wizard_lightgreen head/wizard_purple head/wizard_red head/wizard_white"
BOOKS = "misc/book_black misc/book_blue misc/book_cyan misc/book_green misc/book_red misc/book_white misc/book_yellow"
LIGHTS = "misc/lantern misc/torch misc/fire_green misc/fire_cyan misc/fire_white"
STAVES = "staff_fancy staff_large staff_mage staff_mage_two staff_ring_blue staff_ruby staff_organic staff_skull staff_plain staff_fork staff_sceptre"
PLATE = "armour_blue_gold bplate_green bplate_metal1 breast_black green_chain half_plate half_plate2 metal_blue plate_black plate_and_cloth plate_and_cloth2"
ROBES = "robe_black robe_black_gold robe_black_red robe_blue robe_blue_green robe_blue_white robe_brown robe_cyan robe_green robe_green_gold robe_purple robe_red robe_red_gold robe_white robe_white_blue robe_white_red robe_yellow"
OUTFITS = {
    "wizard": (ROBES, HATS + " " + HOODS, STAVES, BOOKS + " " + LIGHTS),
    "knight": (
        PLATE + " dragonarm_blue dragonarm_gold dragonarm_white dragonarm_cyan",
        "head/helm_green head/helm_red head/helm_plume head/fhelm_gray3 head/black_horn head/full_gold head/horn_gray head/fhelm_horn2 head/viking_gold "
        + HAIR,
        "misc/lantern staff_plain staff_ring_blue - -",
        "shield_kite1 shield_kite2 shield_knight_blue shield_knight_gray buckler_round buckler_green lshield_gold lshield_green doll_only/shield_diamond_yellow misc/torch",
    ),
    "scout": (
        "coat_black coat_red leather2 leather_green leather_heavy leather_jacket leather_metal leather_red leather_stud jacket_stud vest_red shirt_vest animal_skin",
        HOODS
        + " "
        + HAIR
        + " head/straw head/cap_blue head/hat_black head/feather_green head/feather_red",
        "quarterstaff quarterstaff2 staff_organic staff_plain misc/lantern -",
        "buckler_round buckler_spiral buckler_green misc/torch misc/lantern -",
    ),
    "noble": (
        "dress_green dress_white china_red coat_black coat_red robe_black_gold robe_green_gold robe_red_gold robe_white_blue robe_white_red armour_blue_gold robe_purple robe_cyan",
        CROWNS + " " + HAIR + " head/feather_red head/feather_blue head/feather_white",
        "staff_sceptre staff_ruby staff_ring_blue misc/orb -",
        BOOKS + " - - -",
    ),
    "healer": (
        "monk_black monk_blue robe_white robe_white2 robe_white_red robe_white_green robe_white_blue robe_cyan robe_blue_white robe_green robe_brown robe_gray2 robe_yellow",
        HOODS + " " + HAIR + " head/healer head/turban_white head/straw",
        "staff_fancy staff_fork staff_plain staff_ring_blue staff_organic misc/lantern -",
        BOOKS + " " + LIGHTS,
    ),
}
BASES = "human elf deep_elf dwarf deep_dwarf halfling gnome vampire demigod kobold".split()


def description(layer):
    name = layer.split("/")[-1].rstrip("0123456789")
    special = {
        "leather_jacket": "leather jacket",
        "animal_skin": "fur coat",
        "half_plate": "half plate",
        "armour_blue_gold": "blue and gold armor",
        "bplate_metal": "metal breastplate",
        "breast_black": "black breastplate",
        "green_chain": "green chainmail",
        "metal_blue": "blue armor",
        "plate_black": "black plate armor",
        "plate_and_cloth": "cloth and plate armor",
        "china_red": "red tunic",
        "leather": "leather armor",
        "leather_metal": "reinforced leather armor",
        "leather_heavy": "heavy leather armor",
        "leather_stud": "studded leather armor",
        "jacket_stud": "studded jacket",
        "shirt_vest": "vest over a shirt",
        "monk_black": "black monk robe",
        "monk_blue": "blue monk robe",
        "helm_plume": "plumed helmet",
        "black_horn": "black horned helmet",
        "fhelm_horn": "horned helmet",
        "full_gold": "gold helmet",
        "horn_gray": "gray horned helmet",
        "viking_gold": "gold horned helmet",
        "healer": "healer cap",
        "straw": "straw hat",
        "brown": "brown hair",
        "staff_mage": "mage staff",
        "staff_mage_two": "mage staff",
        "staff_organic": "wooden staff",
        "staff_ring_blue": "blue ring staff",
        "staff_fork": "forked staff",
        "staff_sceptre": "scepter",
        "wizard_blackgold": "black and gold wizard hat",
        "wizard_blackred": "black and red wizard hat",
        "wizard_bluegreen": "teal wizard hat",
        "wizard_lightgreen": "light green wizard hat",
    }
    if name in special:
        return special[name]
    if name.startswith(("shield_", "lshield_", "buckler_")):
        return "buckler" if name.startswith("buckler") else "shield"
    noun, *details = name.split("_")
    noun = {
        "fem": "hair",
        "wizard": "wizard hat",
        "bplate": "breastplate",
        "fhelm": "helmet",
        "helm": "helmet",
        "dragonarm": "dragon armor",
        "leather": "leather armor",
    }.get(noun, noun)
    return (" and ".join(details) + " " + noun).strip()


def variants(rng, role, split):
    bodies, heads, mains, extras = [s.split() for s in OUTFITS[role]]

    def reserved(head, body):
        key = f"{head}/{body}".encode()
        return int(hashlib.sha256(key).hexdigest(), 16) % 8 == 0

    pairs = [(h, b) for h in heads for b in bodies if reserved(h, b) == (split == "val")]
    for _ in range(50000):
        head, body = rng.choice(pairs)
        base = rng.choice(BASES)
        gender = rng.choice(["f", "m"])
        main, extra = rng.choice(mains), rng.choice(extras)
        if main == extra != "-" or (main == "misc/lantern" and extra == "misc/torch"):
            continue
        cloak = rng.choice(["black", "gray", "brown", "blue", "red", "white", None, None, None])
        boots = rng.choice(["middle_brown", "middle_gray", "middle_gold", "short_brown2"])
        pants = rng.choice(["pants_black", "pants_brown", "pants_darkgreen", "pants_blue"])
        layers = ([f"cloak/{cloak}"] if cloak else []) + [
            f"base/{base}_{gender}",
            "legs/" + pants,
            "boots/" + boots,
            "body/" + body,
            head,
        ]
        items = []
        for hand, key in enumerate((main, extra), 1):
            if key != "-":
                layers.append(f"hand{hand}/" + key)
                items.append("lantern" if key == "misc/lantern" else description(key))
        prompt = (
            f"pixel art RPG character, {'female' if gender == 'f' else 'male'} "
            f"{base.replace('_', ' ')} {role}, {description(head)}, {description(body)}"
        )
        if items:
            prompt += ", holding " + " and ".join(items)
        yield layers, prompt, head + "+" + body


def assemble(archive):
    notes = archive.read(f"tiles-{REV}/TILES_UNDER_UNKNOWN_LICENSE.md").decode()
    # The release notes mix bare filenames and paths relative to rltiles.
    unknown = {line.strip().removeprefix("- ").removeprefix("rltiles/")
               for line in notes.splitlines()}

    @lru_cache(None)
    def layer(key):
        if Path(key).name + ".png" in unknown or f"player/{key}.png" in unknown:
            raise ValueError("Excluded layer " + key)
        with Image.open(io.BytesIO(archive.read(PREFIX + key + ".png"))) as image:
            if image.size != (32, 32):
                raise ValueError("Unexpected layer size")
            tile = image.convert("RGBA")
            # Strengthen eye contrast on the face beneath any headgear.
            if key.startswith("base/"):
                eye = (255, 212, 88, 255) if "kobold" in key else (33, 22, 37, 255)
                for x in (14, 17):
                    tile.putpixel((x, 6), eye)
            if key.startswith(("head/hood_", "head/wizard_", "head/helm_green")):
                for x in (14, 17):
                    tile.putpixel((x, 6), (0, 0, 0, 0))
            return tile

    rng = random.Random(SEED)
    masks, captions, rows, pixels = set(), set(), [], []
    for split in ("val", "train"):
        for role in OUTFITS:
            remaining = COUNTS[split] // len(OUTFITS)
            for layers, prompt, pair in variants(rng, role, split):
                if prompt in captions:
                    continue
                pic = Image.new("RGBA", (32, 32))
                for key in layers:
                    pic.alpha_composite(layer(key))
                a = np.asarray(pic)
                alpha = a[:, :, 3]
                mask = alpha.tobytes()
                if mask in masks or not 200 <= np.count_nonzero(alpha) <= 850:
                    continue
                if not np.isin(alpha, [0, 255]).all():
                    raise ValueError("Nonbinary alpha")
                masks.add(mask)
                captions.add(prompt)
                rows.append(
                    dict(
                        split=split,
                        category=role,
                        prompt=prompt,
                        layers=layers,
                        pair=pair,
                        hash=hashlib.sha256(a.tobytes()).hexdigest(),
                    )
                )
                pixels.append(a)
                remaining -= 1
                if not remaining:
                    break
            if remaining:
                raise ValueError(f"Insufficient {role} silhouettes for {split}")
    return rows, np.stack(pixels)


def prepare(folder):
    cache = folder / "cache"
    archive = cache / ARCHIVE
    if not archive.exists():
        with urlopen(URL, timeout=60) as source, archive.open("xb") as out:
            out.write(source.read(16 * 1024 * 1024))
    if digest(archive) != SHA:
        raise ValueError("Unexpected CC0 release")
    with ZipFile(archive) as src:
        rows, pixels = assemble(src)
        for name in ("README.md", "ARTISTS.md", "TILES_UNDER_UNKNOWN_LICENSE.md"):
            (folder / ("source-" + name)).write_bytes(src.read(f"tiles-{REV}/" + name))
    np.save(cache / "pixels.npy", pixels)
    (folder / "workload.json").write_bytes(json.dumps(rows, indent=2).encode())
    (folder / "source.json").write_bytes(
        json.dumps(
            dict(url=URL, sha256=SHA, prefix=PREFIX, license="CC0-1.0", seed=SEED, counts=COUNTS),
            indent=2,
        ).encode()
    )
    print(
        "Prepared",
        len(rows),
        "distinct 32px characters",
        digest(folder / "workload.json"),
        flush=True,
    )
