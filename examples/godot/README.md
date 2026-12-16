# The Courtyard

Import `project.godot` in Godot 4 and press **F5**. Walk with WASD or the arrow keys, hold Shift to run and tap Space to jump. Try moving diagonally, then let go to check the idle pose. Tested with Godot 4.5.1.

## Use this hero in your game

Copy the whole `hero/` directory into your project and drag `sprite.tscn` into a 2D scene. Its origin sits at the character's feet. Play a clip by name, such as `$Sprite.play("Run_SE")`. The 32 clips cover Idle, Walk, Run and Jump in eight directions. Jump plays once. The shadow in this demo is a separate node.

## Make the hero yours

1. Open [Sprite Foundry](https://github.com/kasualnomad/sprite-foundry) and import `hero/source.json`. This contains the rig, poses and palette.
2. Pick the scarf color, choose a replacement and click **Replace** to update every frame. Save a revision.
3. Export **Godot**. Back up the original hero folder, then put the four exported files directly in `hero/`. Keep the original action names for this controller.
4. Return to Godot, let the atlas reimport and press **F5**.

## Check from a terminal

Run these commands inside this folder with Godot 4 on your PATH.

```sh
godot --headless --import
godot --headless --script check.gd --fixed-fps 60 --quit-after 300
```

[Sprite Foundry](https://github.com/kasualnomad/sprite-foundry) includes this sample and its hero under the MIT license.
