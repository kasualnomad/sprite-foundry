"""Train a character adapter in an isolated folder. Keep all inputs on failure."""

import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
import tempfile
from collections import Counter
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image
from safetensors.numpy import load_file

import poses
from characters import ARCHIVE, COUNTS, OUTFITS, SHA, prepare
from prepare import ROOT, digest

HERE = Path(__file__).resolve().parent
RUNS = ROOT / "runs"
FILES = (ARCHIVE, "pixels.npy", "captions.f32", "captions.json", "parity.f32")


def read(path):
    return json.loads(path.read_bytes())


def record(path, value):
    with path.open("x", encoding="utf8") as out:
        json.dump(value, out, allow_nan=False, indent=2)


def audit(job):
    """Check each image, all five roles, and head/body separation before fitting."""
    rows = read(job / "workload.json")
    pixels = np.load(job / "cache" / "pixels.npy", allow_pickle=False)
    expected = {(s, k): n // len(OUTFITS) for s, n in COUNTS.items() for k in OUTFITS}
    if Counter((r["split"], r["category"]) for r in rows) != expected:
        raise ValueError("Incorrect split or role counts")
    if pixels.dtype != np.uint8 or pixels.shape != (len(rows), 32, 32, 4):
        raise ValueError("Invalid input dimensions")
    generated = any("pose" in row for row in rows)
    if generated:
        poses.audit_poses(rows, pixels)
        source = read(job / "source.json")
        if source["generator"] != "poses.py" or source["sha256"] != digest(Path(poses.__file__)):
            raise ValueError("Mismatched pose generator")
    pairs, masks, prompts = {}, set(), set()
    for row, image in zip(rows, pixels):
        pair = row["pair"]
        if pairs.setdefault(pair, row["split"]) != row["split"]:
            raise ValueError("Outfit leaked between splits")
        mask = image[:, :, 3].tobytes()
        if (
            mask in masks
            or row["prompt"] in prompts
            or len(row["prompt"]) > 150
            or hashlib.sha256(image.tobytes()).hexdigest() != row["hash"]
        ):
            raise ValueError("Duplicate or damaged input")
        masks.add(mask)
        prompts.add(row["prompt"])
    return dict(
        rows=len(rows),
        unique_masks=len(masks),
        unique_prompts=len(prompts),
        unique_outfits=len(pairs),
        generated=generated,
        workload=digest(job / "workload.json"),
    )


def inventory(job, *, generated=False):
    """Restrict cleanup to regular files created inside this job's own cache."""
    cache = job / "cache"
    if (
        job.parent != RUNS
        or not job.name.startswith("characters-")
        or cache.resolve(strict=True) != cache
        or cache.is_symlink()
    ):
        raise ValueError("Refusing unexpected cache location")
    entries = {}
    for name in FILES:
        if generated and name == ARCHIVE:
            continue
        path = cache / name
        if path.is_symlink() or not path.is_file() or path.resolve(strict=True) != path:
            raise ValueError("Unexpected cache file " + name)
        stat = path.stat()
        entries[name] = dict(size=stat.st_size, sha256=digest(path))
    return entries


def preview_indices(rows):
    """Return positions within the holdout, covering every pose once when available."""
    if not rows or "pose" not in rows[0]:
        return range(0, len(rows), 50)
    return [
        next(
            i
            for i, row in enumerate(rows)
            if row["category"] == poses.ROLES[k // 2] and row["pose"] == pose
        )
        for k, pose in enumerate(poses.POSES)
    ]


def validate(job, workload):
    """Require the complete epoch, validation replay, adapter and finished sheet."""
    info = read(job / "run.json")
    replay = read(job / "replay.json")
    if (
        info["dataset"] != "characters"
        or info["workload"] != workload
        or digest(job / "workload.json") != workload
        or info["rows"] != COUNTS["train"]
        or info["validation_rows"] != COUNTS["val"]
        or replay["rows"] != COUNTS["val"]
        or len(info["epochs"]) != 1
        or info["batch"] != 4
    ):
        raise ValueError("Incomplete run")
    epoch = info["epochs"][0]
    before, after = info["validation_before"], replay["validation_mse"]
    if (
        epoch["epoch"] != 1
        or epoch["steps"] * info["batch"] != info["rows"]
        or epoch["updated_projections"] != 8
        or not all(
            math.isfinite(x) and x >= 0
            for x in (before, after, epoch["validation_mse"], epoch["train_mse"])
        )
        or abs(after - epoch["validation_mse"]) > 1e-6
        or after >= before
    ):
        raise ValueError("Validation did not confirm a lower loss. Keeping the cache.")
    checkpoint = job / "epoch-1.safetensors"
    if (
        epoch["checkpoint"] != checkpoint.name
        or epoch["sha256"] != digest(checkpoint)
        or epoch["sha256"] != replay["sha256"]
    ):
        raise ValueError("Checkpoint changed")
    weights = load_file(checkpoint)
    if (
        len(weights) != 16
        or sum(x.size for x in weights.values()) != 73728
        or not all(np.isfinite(x).all() for x in weights.values())
    ):
        raise ValueError("Invalid adapter")
    prompts = read(job / "prompts.json")
    validation = [r for r in read(job / "workload.json") if r["split"] == "val"]
    expected = [validation[i]["prompt"] for i in preview_indices(validation)]
    if prompts != expected or len(prompts) != 10:
        raise ValueError("Missing comparison prompts")
    with Image.open(job / "comparison.png") as sheet:
        sheet.load()
        if sheet.size != (1600, 320) or sheet.format != "PNG":
            raise ValueError("Invalid comparison sheet")
        for y in (0, 160):
            for x in range(0, 1600, 160):
                if len(sheet.crop((x, y, x + 160, y + 160)).getcolors(25600)) < 3:
                    raise ValueError("Empty comparison cell")
    return dict(
        status="passed",
        before=before,
        after=after,
        checkpoint=epoch["sha256"],
        workload=workload,
        comparison=digest(job / "comparison.png"),
    )


def finish(job, original, workload, keep_cache=False):
    result = validate(job, workload)
    if inventory(job, generated=ARCHIVE not in original) != original:
        raise ValueError("Cache changed during training. Nothing removed.")
    record(job / "validation.json", result)
    removed = {}
    if not keep_cache:
        for name in FILES:
            if name not in original:
                continue
            (job / "cache" / name).unlink()
            removed[name] = original[name]["size"]
        # Leave any unrelated file (including files a user added) alone.
        cache = job / "cache"
        if not any(cache.iterdir()):
            cache.rmdir()
    receipt = dict(removed=removed, bytes_removed=sum(removed.values()), kept=keep_cache)
    record(job / "cleanup.json", receipt)
    print("Validation passed. Cache bytes removed", receipt["bytes_removed"], flush=True)


def fit(job, device, keep_cache=False):
    if job.parent != RUNS or job.resolve(strict=True) != job:
        raise ValueError("Expected a local run directory")
    checked = audit(job)
    original = inventory(job, generated=checked["generated"])
    if (
        (not checked["generated"] and original[ARCHIVE]["sha256"] != SHA)
        or original["captions.f32"]["size"] != checked["rows"] * 96 * 2049 * 4
        or read(job / "cache" / "captions.json")["sha256"] != checked["workload"]
    ):
        raise ValueError("Incomplete data preparation")
    record(job / "inputs.json", dict(**checked, files=original))
    # Child processes exit before cleanup, releasing all Windows memory maps.
    subprocess.run(
        [sys.executable, "-B", HERE / "train.py", "--worker", job, "--device", device], check=True
    )
    subprocess.run([sys.executable, "-B", HERE / "preview.py", job], check=True)
    subprocess.run(["node", HERE / "preview.js", job], check=True)
    finish(job, original, checked["workload"], keep_cache)


def train(device, keep_cache=False, varied=False):
    RUNS.mkdir(parents=True, exist_ok=True)
    job = Path(
        tempfile.mkdtemp(prefix=datetime.now().strftime("characters-%Y%m%d-%H%M%S-"), dir=RUNS)
    )
    print("Run directory", job, flush=True)
    (job / "cache").mkdir()
    if varied:
        poses.prepare(job)
    else:
        prepare(job)
    subprocess.run(
        ["node", HERE / "encode.js", job], env={**os.environ, "FOUNDRY_DEVICE": "cpu"}, check=True
    )
    fit(job, device, keep_cache)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--device", default="AMD Radeon RX 7900 XT")
    parser.add_argument("--keep-cache", action="store_true")
    parser.add_argument(
        "--poses",
        action="store_true",
        help="Use native multi-pose drawings with two clear pixels on every side",
    )
    parser.add_argument("--worker", type=Path, help=argparse.SUPPRESS)
    options = parser.parse_args()
    if options.worker is None:
        train(options.device, options.keep_cache, options.poses)
    else:
        from bench import run

        run(options.device, 1, 1, False, options.worker)
