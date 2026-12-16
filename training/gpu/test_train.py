"""Offline checks for the post-validation cleanup boundary, no GPU needed."""

import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image
from safetensors.numpy import save_file

import train
from prepare import digest


class DatasetTests(unittest.TestCase):
    def test_class_balance_and_holdout(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(train, "COUNTS", {"val": 5, "train": 5}),
        ):
            job = Path(tmp)
            (job / "cache").mkdir()
            data = np.zeros((10, 32, 32, 4), dtype=np.uint8)
            rows = []
            for i, role in enumerate(list(train.OUTFITS) * 2):
                data[i, : 10 + i, :, 3] = 255
                rows.append(
                    dict(
                        category=role,
                        split="val" if i < 5 else "train",
                        pair=str(i),
                        hash=hashlib.sha256(data[i].tobytes()).hexdigest(),
                        prompt=str(i),
                    )
                )
            np.save(job / "cache" / "pixels.npy", data)
            file = job / "workload.json"
            train.record(file, rows)
            self.assertEqual(train.audit(job)["unique_masks"], 10)
            for field in ["pair", "prompt", "split", "hash"]:
                broken = [dict(row) for row in rows]
                broken[-1][field] = rows[0][field]
                file.write_text(json.dumps(broken))
                with self.assertRaises(ValueError):
                    train.audit(job)


class CleanupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        runs = root / "runs"
        guard = patch.object(train, "RUNS", runs)
        guard.start()
        self.addCleanup(guard.stop)
        self.job = runs / "characters-test"
        self.cache = self.job / "cache"
        self.cache.mkdir(parents=True)
        for name in train.FILES:
            (self.cache / name).write_bytes(name.encode())
        self.original = train.inventory(self.job)
        self.protected = [
            root / "base.safetensors",
            root / "captions.f32",
            runs / "previous" / "cache" / "pixels.npy",
        ]
        for path in self.protected:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(b"saved")
        rows = [dict(split="val", prompt=str(i)) for i in range(500)]
        train.record(self.job / "workload.json", rows)
        train.record(self.job / "prompts.json", [r["prompt"] for r in rows[::50]])
        self.key = digest(self.job / "workload.json")
        ckpt = self.job / "epoch-1.safetensors"
        save_file({str(i): np.ones(4608, dtype=np.float32) for i in range(16)}, ckpt)
        sha = digest(ckpt)
        self.epoch = dict(
            epoch=1,
            checkpoint=ckpt.name,
            sha256=sha,
            steps=1250,
            validation_mse=0.08,
            train_mse=0.07,
            updated_projections=8,
        )
        self.info = dict(
            dataset="characters",
            workload=self.key,
            rows=5000,
            validation_rows=500,
            batch=4,
            validation_before=0.1,
            epochs=[self.epoch],
        )
        train.record(self.job / "replay.json", dict(sha256=sha, validation_mse=0.08, rows=500))
        Image.fromarray(np.tile(np.arange(1600, dtype=np.uint8), (320, 1))).save(
            self.job / "comparison.png"
        )

    def finish(self, keep=False):
        train.record(self.job / "run.json", self.info)
        train.finish(self.job, self.original, self.key, keep)

    def assert_preserved(self):
        self.assertTrue(all((self.cache / name).is_file() for name in train.FILES))
        self.assertFalse((self.job / "cleanup.json").exists())

    def tearDown(self):
        for path in self.protected:
            self.assertEqual(path.read_bytes(), b"saved")

    def test_success_reclaims_exact_bytes_and_retains_results(self):
        self.finish()
        self.assertFalse(self.cache.exists())
        receipt = train.read(self.job / "cleanup.json")
        self.assertEqual(receipt["bytes_removed"], sum(len(n) for n in train.FILES))
        for name in ("workload.json", "validation.json", "comparison.png", "epoch-1.safetensors"):
            self.assertTrue((self.job / name).is_file())

    def test_unrelated_cache_files_survive(self):
        extra = self.cache / "keep.png"
        extra.write_bytes(b"private")
        self.finish()
        self.assertEqual(extra.read_bytes(), b"private")
        self.assertFalse((self.cache / "pixels.npy").exists())

    def test_no_improvement(self):
        self.info["validation_before"] = 0.07
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_corrupt_checkpoint(self):
        (self.job / "epoch-1.safetensors").write_bytes(b"broken")
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_incomplete_epoch(self):
        self.epoch["steps"] -= 1
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_replay_mismatch(self):
        self.epoch["validation_mse"] = 0.09
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_incomplete_preview(self):
        Image.new("RGBA", (1600, 320)).save(self.job / "comparison.png")
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_changed_input(self):
        (self.cache / "pixels.npy").write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.finish()
        self.assert_preserved()

    def test_non_run_directory(self):
        with self.assertRaises(ValueError):
            train.inventory(self.job.parent)
        self.assert_preserved()

    def test_opt_out(self):
        self.finish(keep=True)
        self.assertEqual(train.read(self.job / "cleanup.json")["bytes_removed"], 0)
        self.assertEqual(train.inventory(self.job), self.original)


if __name__ == "__main__":
    unittest.main()
