"""Space to jump, arrows to change facing. Run with --check for a headless smoke test."""
import json
import os
import sys
from pathlib import Path

CHECK = "--check" in sys.argv
if CHECK:
    os.environ["SDL_VIDEODRIVER"] = "dummy"
    os.environ["SDL_AUDIODRIVER"] = "dummy"

import pygame

HERO = Path(__file__).resolve().parent / "hero"
SHEET = json.loads((HERO / "clips.json").read_text(encoding="utf-8"))
CLIPS = {clip["name"]: clip for clip in SHEET["clips"]}


def sample(clip, seconds):
    cells = clip["frames"]
    index = int(seconds * clip["fps"])
    return cells[index % len(cells) if clip["loop"] else min(index, len(cells) - 1)]


def draw(screen, atlas, clip, seconds, foot):
    f = sample(clip, seconds)
    px, py = SHEET["pivot"]
    screen.fill("#213049")
    screen.blit(atlas, (foot[0] - px, foot[1] - py), (f["x"], f["y"], f["w"], f["h"]))


def main():
    pygame.init()
    window = pygame.display.set_mode((480, 320))
    pygame.display.set_caption("Sprite Foundry | Arrows to turn, Space to jump")
    surface = pygame.Surface((96, 64))
    atlas = pygame.image.load(str(HERO / "atlas.png")).convert_alpha()
    foot = (48, 52)
    if CHECK:
        assert atlas.get_size() == (SHEET["width"], SHEET["height"])
        count = 0
        for clip in CLIPS.values():
            for i, frame in enumerate(clip["frames"]):
                seconds = (i + 0.5) / clip["fps"]
                assert sample(clip, seconds) == frame
                draw(surface, atlas, clip, seconds, foot)
                bounds = pygame.Rect(frame["x"], frame["y"], frame["w"], frame["h"])
                assert atlas.get_rect().contains(bounds)
                assert pygame.mask.from_surface(atlas.subsurface(bounds)).count() > 0
                assert surface.get_at((0, 0)) != surface.get_at((foot[0], foot[1] - 18))
                count += 1
        assert sample(CLIPS["Jump_SE"], 10) == CLIPS["Jump_SE"]["frames"][-1]
        assert sample(CLIPS["Run_SE"], 8 / 14) == CLIPS["Run_SE"]["frames"][0]
        print(f"Checked {count} frames in {len(CLIPS)} clips")
        return

    clock = pygame.time.Clock()
    action, facing, seconds = "Run", "SE", 0
    while True:
        seconds += clock.tick(60) / 1000
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                return
            if event.type == pygame.KEYDOWN and event.key == pygame.K_SPACE:
                action, seconds = "Jump", 0
        keys = pygame.key.get_pressed()
        vertical = "N" if keys[pygame.K_UP] else "S" if keys[pygame.K_DOWN] else ""
        horizontal = "W" if keys[pygame.K_LEFT] else "E" if keys[pygame.K_RIGHT] else ""
        facing = vertical + horizontal or facing
        clip = CLIPS[f"{action}_{facing}"]
        if not clip["loop"] and seconds * clip["fps"] >= len(clip["frames"]):
            action, seconds = "Run", 0
            clip = CLIPS[f"Run_{facing}"]
        draw(surface, atlas, clip, seconds, foot)
        pygame.transform.scale(surface, window.get_size(), window)
        pygame.display.flip()


if __name__ == "__main__":
    try:
        main()
    finally:
        pygame.quit()
