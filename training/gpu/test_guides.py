"""Offline checks for conditioning, CLI validation and native PNG registration."""

import json
import tempfile
import unittest
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path

import numpy as np
import torch
from PIL import Image

from guide import Guide, fidelity, finalize, settle_fills
from guided import options, inputs, export
from preview import sample
from review import geometry
from rig import COATS, PRESETS, preset


class GuideTests(unittest.TestCase):
    def test_profiles_and_framing(self):
        for role in COATS:
            for pose in PRESETS:
                image = preset(pose, role)
                stats = geometry(image)
                self.assertGreaterEqual(stats["margin"], 2)
                self.assertEqual(np.where(image[:, :, 3])[0].max(), 26 if pose == "jump" else 29)
                self.assertEqual(stats["detached"], 0)
                if pose.endswith("right"):
                    left = preset(pose.replace("right", "left"), role)
                    np.testing.assert_array_equal(left, image[:, ::-1])
            high = preset("walk-right", role)
            low = preset("crouch-right", role)
            self.assertGreaterEqual(
                np.where(low[:, :, 3])[0].min() - np.where(high[:, :, 3])[0].min(), 3
            )

    def test_masks_and_files(self):
        frame = preset("back", "healer")
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "pose.png"
            Image.fromarray(frame).save(path)
            layout = Guide.read(path, "layout")
            alpha = Guide.read(path, "silhouette")
            np.testing.assert_array_equal(layout.image, frame)
            self.assertTrue((alpha.image[alpha.mask, :3] == 255).all())
            Image.fromarray(frame[:, :, 3]).save(path)
            np.testing.assert_array_equal(Guide.read(path, "silhouette").mask, alpha.mask)
            Image.fromarray(frame[:, :, 3]).convert("1").save(path)
            np.testing.assert_array_equal(Guide.read(path, "silhouette").image, alpha.image)
            with self.assertRaises(ValueError):
                Guide.read(path, "layout")
            for size in (16, 32, 64):
                Image.new("RGBA", (size, size)).save(path)
                with self.assertRaises(ValueError):
                    Guide.read(path, "silhouette")
            Image.fromarray(frame).save(
                path, save_all=True, append_images=[Image.fromarray(preset("wave", "healer"))]
            )
            with self.assertRaises(ValueError):
                Guide.read(path, "layout")

    def test_path_and_color_independence(self):
        gen = torch.Generator().manual_seed(10)
        noise = torch.randn(1, 1024, 4, generator=gen)
        x = torch.randn(1, 1024, 4, generator=gen)
        image = preset("walk-left", "scout")
        alt = image.copy()
        alt[:, :, :3] = 255 - alt[:, :, :3]
        silhouette = Guide(image, "silhouette")
        outline = silhouette.bind(noise)(x, 0.5)
        torch.testing.assert_close(
            outline, Guide(alt, "silhouette").bind(noise)(x, 0.5), rtol=0, atol=0
        )
        expected = (noise + torch.from_numpy(image.astype("f") / 127.5 - 1).reshape(1, 1024, 4)) / 2
        mask = silhouette.mask.flatten()
        torch.testing.assert_close(outline[:, :, 3], expected[:, :, 3])
        torch.testing.assert_close(outline[:, ~mask], expected[:, ~mask])
        torch.testing.assert_close(outline[:, mask, :3], x[:, mask, :3])
        color = Guide(image, "layout").bind(noise)(x, 0.5)
        self.assertFalse(torch.allclose(color, outline))
        self.assertFalse(torch.allclose(color, Guide(alt, "layout").bind(noise)(x, 0.5)))

    def test_sampler_reuses_original_noise_and_leaves_final_prediction_unlocked(self):
        class Net:
            device = "cpu"

            def __init__(self):
                self.calls = []

            def __call__(self, x, *args):
                self.calls.append(x.clone())
                return torch.ones_like(x)

        net = Net()
        guide = Guide(preset("run-left", "scout"), "silhouette")
        raw = sample(net, None, None, 123, guide)
        self.assertEqual(len(net.calls), 24)
        noise = net.calls[0][0]
        target = torch.from_numpy(guide.image.astype("f") / 127.5 - 1).reshape(1024, 4)
        for step, call in enumerate(net.calls):
            expected = noise * (1 - step / 24) + target * (step / 24)
            torch.testing.assert_close(call[0, :, 3], expected[:, 3])
        last = (net.calls[-1][:1] - 1 / 24).numpy()
        np.testing.assert_array_equal(raw, np.rint(np.clip((last + 1) * 127.5, 0, 255)))
        plain = Net()
        sample(plain, None, None, 123)
        torch.testing.assert_close(net.calls[0], plain.calls[0])
        torch.testing.assert_close(plain.calls[1], plain.calls[0] - 1 / 24)

    def test_final_alpha_and_score_before_lock(self):
        raw = np.full((1, 32, 32, 4), 160, dtype="uint8")
        mask = np.zeros((1, 32, 32), dtype=bool)
        mask[:, 3:7, 4:10] = True
        mask[:, 4, 5] = False
        mask[:, 31, 31] = True
        original = raw.copy()
        self.assertEqual(fidelity(raw[0], mask[0]), dict(iou=24 / 1024, mismatched=1000))
        png = finalize([["sprite", 123]], raw, mask)
        np.testing.assert_array_equal(png[:, :, :, 3], mask * 255)
        np.testing.assert_array_equal(raw, original)

    def test_smoothing_cannot_bleed_across_color_boundaries_or_edges(self):
        layouts = np.full((1, 32, 32, 4), 255, dtype="uint8")
        raw = layouts.copy()
        raw[:, :, -1, :3] = 0
        layouts[:, 1, 1, :3] = 12
        raw[:, 1, 1, :3] = 0
        raw[:, 6, 6, :3] = 0
        out = settle_fills(raw, layouts)
        self.assertEqual(out[0, 1, 1, 0], 0)
        self.assertEqual(out[0, 5, 0, 0], 255)
        self.assertGreater(out[0, 6, 6, 0], 0)

    def test_strip_matches_individual_exports(self):
        args, spec = options(["run", "--prompt", "forest scout", "--role", "scout", "--sheet"])
        guides = inputs(args, spec)
        raw = np.stack([g.image for g in guides.values()])
        with tempfile.TemporaryDirectory() as d:
            paths = export(Path(d), args, spec, guides, raw, "base", "adapter")
            sheet = np.array(Image.open(paths["sheet"]))
            self.assertEqual(sheet.shape, (32, 32 * len(PRESETS), 4))
            info = json.loads(Path(paths["recipe"]).read_bytes())
            self.assertEqual([f["pose"] for f in info["frames"]], list(PRESETS))
            for frame in info["frames"]:
                x = frame["x"]
                img = np.array(Image.open(Path(d) / "frames" / (frame["pose"] + ".png")))
                np.testing.assert_array_equal(sheet[:, x : x + 32], img)

    def test_cli_validates_controls(self):
        cmd = ["run", "--prompt", "forest guide"]
        with redirect_stderr(StringIO()):
            for bad in (
                [],
                ["--pose", "wave"],
                ["--layout", "a.png", "--coat", "red"],
                ["--layout", "a.png", "--silhouette", "b.png"],
                ["--layout", "a.png", "--strength", "nan"],
                ["--silhouette", "b.png", "--seed", "-1"],
            ):
                with self.assertRaises(SystemExit):
                    options(cmd + bad)
        _, spec = options(
            cmd + ["--pose", "run-left", "--role", "scout", "--coat", "red", "--skin", "0"]
        )
        self.assertEqual(spec, dict(pose="run-left", role="scout", coat="red", skin=0))
