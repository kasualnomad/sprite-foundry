"""Create a deterministic, sheet-disjoint workload. Use licensed public data only."""
import hashlib
import io
import json
import random
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "gpu.local"
SEED = 15503
CATEGORIES = ("animals_poses", "creatures", "nature_props", "food", "pets",
              "kitchen", "plants", "decor", "kitchen_food_more", "electronics")
SOURCES = {
    "train.parquet": "afd3e1c52fd30673f17c25e4d3161e572e674b94c7bcf269c8def1fac977ed1c",
    "val.parquet": "bd0d53ff0bc75681cdba1e5f015ad22f7e6d887fc90741643528dc66e97f4b48",
    "base.safetensors": "14c8390efb2fd9309655dc6d49fe2f1dcb3db7ec09360fb41ba0d12719b844f8",
}


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def select():
    rng = random.Random(SEED)
    selected, pixels = [], []
    seen, captions, masks, reserved = set(), set(), set(), set()
    # Reserve the validation sheets first. A sprite, title or exact silhouette
    # can occur at most once in the entire set, including across splits.
    for split, limit in (("val", 5), ("train", 50)):
        path = ROOT / (split + ".parquet")
        if digest(path) != SOURCES[path.name]:
            raise ValueError("Source checksum mismatch " + path.name)
        groups = {category: [] for category in CATEGORIES}
        for batch in pq.ParquetFile(path).iter_batches(1024):
            for r in batch.to_pylist():
                if (r["category"] in groups and not r["flags"] and
                        r["sheet_id"] not in reserved and r["backend"] == "sheet"):
                    groups[r["category"]].append(r)
        for cat, pool in groups.items():
            rng.shuffle(pool)
            count = 0
            for r in pool:
                text = r["caption"].strip()
                if text.casefold() in captions:
                    continue
                with Image.open(io.BytesIO(r["image"]["bytes"])) as im:
                    if im.size != (32, 32):
                        continue
                    a = np.array(im.convert("RGBA"))
                if not np.isin(a[:, :, 3], [0, 255]).all():
                    continue
                mask = a[:, :, 3] == 255
                if not 50 <= mask.sum() <= 940:
                    continue
                a[~mask] = 0
                shape = hashlib.sha256(mask.tobytes()).hexdigest()
                key = hashlib.sha256(a.tobytes()).hexdigest()
                if key in seen or shape in masks:
                    continue
                seen.add(key)
                captions.add(text.casefold())
                masks.add(shape)
                selected.append(dict(split=split, prompt=text, category=cat,
                                     sheet=r["sheet_id"], file=r["file"], hash=key))
                pixels.append(a)
                count += 1
                if count == limit:
                    break
            if count != limit:
                raise ValueError((split, cat, count, limit))
        reserved.update(row["sheet"] for row in selected)
    return selected, np.stack(pixels)


if __name__ == "__main__":
    rows, rgba = select()
    np.save(ROOT / "pixels.npy", rgba)
    path = ROOT / "workload.json"
    path.write_text(json.dumps(rows, ensure_ascii=True, indent=2), encoding="ascii")
    print("500 distinct train + 50 validation", digest(path))
    for split in ("train", "val"):
        print(split, len({r['sheet'] for r in rows if r['split'] == split}), "sheets")
