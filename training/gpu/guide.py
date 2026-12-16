"""Sampling-time control for native 32 x 32 outlines and color layouts."""

import base64

import numpy as np
import torch
from PIL import Image

from review import finish


class Guide:
    def __init__(self, image, mode):
        if (
            mode not in ("silhouette", "layout")
            or image.shape != (32, 32, 4)
            or image.dtype != np.uint8
        ):
            raise ValueError("Expected 32 by 32 RGBA and silhouette or layout")
        self.mode = mode
        self.image = image.copy()
        self.mask = self.image[:, :, 3] >= 128
        if not self.mask.any() or self.mask.all():
            raise ValueError("Guide must have both foreground and background")
        self.image[~self.mask] = 0
        self.image[self.mask, 3] = 255
        if mode == "silhouette":
            self.image[self.mask, :3] = 255

    @classmethod
    def read(cls, path, mode):
        with Image.open(path, formats=["PNG"]) as src:
            if src.size != (32, 32) or src.n_frames != 1:
                raise ValueError("Use a single 32 by 32 PNG")
            pic = src.convert("RGBA")
            if mode == "silhouette" and src.mode in ("1", "L") and "transparency" not in src.info:
                pic.putalpha(src.convert("L"))
            return cls(np.array(pic), mode)

    def bind(self, noise):
        # The velocity model sees (1-t)*clean + t*noise during training. Follow
        # this exact path on alpha and background, reusing the original noise.
        target = (
            torch.from_numpy(self.image.astype("f") / 127.5 - 1)
            .reshape(1, 1024, 4)
            .to(noise.device)
        )
        weight = np.zeros_like(self.image, dtype="f")
        weight[self.mask, :3] = 1
        if self.mode == "layout":
            # Hold ink more tightly than fills so a one-pixel eye survives.
            ink = self.mask & (self.image[:, :, :3].max(axis=2) <= 48)
            weight[ink, :3] = 0.2
        inside = torch.from_numpy(weight).reshape(1, 1024, 4).to(noise.device)

        def project(x, progress):
            path = target * progress + noise * (1 - progress)
            # Ease off the RGB constraint to let the sampler shade the interior.
            mix = 0 if self.mode == "silhouette" else 0.75 * (1 - progress) ** 0.75
            return path + (x - path) * inside * (1 - mix)

        return project


def fidelity(raw, target):
    """Threshold the last model step before pinning alpha for the PNG."""
    mask = raw[:, :, 3] >= 128
    return dict(
        iou=float((mask & target).sum() / (mask | target).sum()),
        mismatched=int((mask != target).sum()),
    )


def settle_fills(raw, layouts):
    """Dampen speckling only within like-colored parts of the input drawing."""
    # Pad instead of wrapping, including for a custom layout at the canvas edge.
    pad = ((0, 0), (1, 1), (1, 1), (0, 0))
    colors = np.pad(layouts, pad)
    rgb = np.pad(raw[:, :, :, :3].astype(np.float32), pad)
    total = np.zeros_like(raw[:, :, :, :3], dtype=np.float32)
    count = np.zeros_like(raw[:, :, :, 3:], dtype=np.int32)
    for y in range(3):
        for x in range(3):
            if (x, y) == (1, 1):
                continue
            same = np.all(layouts == colors[:, y : y + 32, x : x + 32], axis=-1, keepdims=True)
            total += rgb[:, y : y + 32, x : x + 32] * same
            count += same
    mean = total / np.maximum(count, 1)
    out = raw.copy()
    # Small features such as eyes and one-pixel highlights keep their own value.
    mix = np.where((count >= 3) & (layouts[:, :, :, 3:] > 0), 0.52, 0)
    out[:, :, :, :3] = np.rint(raw[:, :, :, :3] * (1 - mix) + mean * mix)
    return out


def finalize(cases, raw, masks=None, layouts=None):
    """Keep artist registration and holes. Never fill missing RGB from the guide."""
    locked = settle_fills(raw, layouts) if layouts is not None else raw.copy()
    if masks is not None:
        locked[~masks] = 0
        locked[masks, 3] = 255
    out = finish(cases, [base64.b64encode(locked.tobytes()).decode()], masks is not None)[0]
    if masks is not None and not np.array_equal(out[:, :, :, 3], masks * 255):
        raise ValueError("Finishing changed the guide silhouette")
    return out
