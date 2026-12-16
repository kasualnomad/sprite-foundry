"""Offline safety and artwork checks for the fixed 5,000-sprite experiment."""

import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

import numpy as np

import poses
import train
from compare import scaled
from review import geometry, counts


class StrengthTests(unittest.TestCase):
    def test_residual_is_scaled_exactly_once(self):
        # A and B stand for a rank-one projection. A new level must never
        # accumulate changes made at a previously tested strength.
        weights = {"qkv20.a": np.array([[2.0, 3.0]]), "qkv20.b": np.array([[5.0], [4.0]])}
        original = weights["qkv20.b"] @ weights["qkv20.a"]
        for level in (0, 0.25, 0.5, 0.75, 1, 0.25):
            view = scaled(weights, level)
            np.testing.assert_array_equal(view["qkv20.b"] @ view["qkv20.a"], level * original)
        np.testing.assert_array_equal(weights["qkv20.b"] @ weights["qkv20.a"], original)

    def test_invalid_strengths(self):
        for value in (-1, 1.01, float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                scaled({}, value)

    def test_frame_and_fragment_counts(self):
        image = np.zeros((32, 32, 4), dtype=np.uint8)
        with self.assertRaises(ValueError):
            geometry(image)
        image[2:30, 2:30, 3] = 255
        clear = geometry(image)
        self.assertEqual(clear["margin"], 2)
        image[1, 1, 3] = 255
        diagonal = geometry(image)
        self.assertEqual(diagonal["detached"], 0)
        image[31, 0, 3] = 255
        border = geometry(image)
        self.assertEqual(border["detached"], 1)
        self.assertEqual(
            counts([clear, diagonal, border]), dict(edge=1, clear_two=1, disconnected=1)
        )


class PoseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.job = Path(cls.tmp.name).resolve() / "runs" / "characters-poses-test"
        (cls.job / "cache").mkdir(parents=True)
        poses.prepare(cls.job)
        cls.rows = train.read(cls.job / "workload.json")
        cls.pixels = np.load(cls.job / "cache" / "pixels.npy", allow_pickle=False)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_disjoint_data_and_preview_coverage(self):
        result = train.audit(self.job)
        self.assertTrue(result["generated"])
        self.assertEqual((result["unique_masks"], result["unique_prompts"]), (5500, 5500))
        val = [r for r in self.rows if r["split"] == "val"]
        previews = [val[i] for i in train.preview_indices(val)]
        self.assertEqual([r["pose"] for r in previews], list(poses.POSES))
        self.assertEqual(Counter(r["category"] for r in previews), {k: 2 for k in poses.ROLES})
        cases = json.loads(Path(__file__).with_name("review.json").read_bytes())
        self.assertFalse(
            {p for pairs in cases.values() for p, _ in pairs} & {r["prompt"] for r in self.rows}
        )

    def test_all_drawings_connected_and_padded(self):
        for image in self.pixels:
            result = geometry(image)
            self.assertEqual(result["detached"], 0)
            self.assertGreaterEqual(result["margin"], 2)

    def test_missing_margin_or_pose_is_rejected(self):
        invalid = self.pixels.copy()
        invalid[-1, 1, 3, 3] = 255
        with self.assertRaises(ValueError):
            poses.audit_poses(self.rows, invalid)
        bad = [dict(self.rows[0], pose="unknown"), *self.rows[1:]]
        with self.assertRaises(ValueError):
            poses.audit_poses(bad, self.pixels)

    def test_cleanup_leaves_unrelated_archive_alone(self):
        job = self.job.parent / "characters-cleanup"
        (job / "cache").mkdir(parents=True)
        with patch.object(train, "RUNS", job.parent):
            for name in train.FILES:
                (job / "cache" / name).write_bytes(b"test")
            entries = train.inventory(job, generated=True)
            self.assertNotIn(train.ARCHIVE, entries)
            with patch.object(train, "validate", return_value={"status": "passed"}):
                train.finish(job, entries, "example")
            self.assertTrue((job / "cache" / train.ARCHIVE).exists())
            self.assertFalse((job / "cache" / "captions.f32").exists())


if __name__ == "__main__":
    unittest.main()
