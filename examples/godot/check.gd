extends SceneTree

func _initialize():
    call_deferred("verify")

func verify():
    var game = load("res://courtyard.tscn").instantiate()
    root.add_child(game)
    game.set_physics_process(false)
    var hero = game.hero
    var ok = hero.animation == "Idle_S" and hero.sprite_frames.get_animation_names().size() == 32
    for i in range(8):
        var direction = Vector2.RIGHT.rotated(i * PI / 4)
        var previous = game.foot
        game.move(direction, false, false, 0.05)
        ok = ok and hero.animation == "Walk_" + game.DIRECTIONS[i] and previous != game.foot
        game.move(direction, true, false, 0.05)
        ok = ok and hero.animation == "Run_" + game.DIRECTIONS[i]
    game.move(Vector2.ZERO, false, true, 0.0)
    ok = ok and hero.animation == "Jump_NE" and hero.offset == Vector2(-16, -38)
    ok = ok and hero.sprite_frames.get_frame_count("Jump_NE") == 12
    await hero.animation_finished
    game.move(Vector2.ZERO, false, false, 0.0)
    ok = ok and hero.animation == "Idle_NE" and not game.jumping
    print("Courtyard playback check: ", ok)
    quit(0 if ok else 1)
