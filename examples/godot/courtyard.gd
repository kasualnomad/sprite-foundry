extends Node2D

const DIRECTIONS = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"]
@onready var hero: AnimatedSprite2D = $Hero
var foot := Vector2(192, 113)
var facing := "S"
var jumping := false
var jump_held := false

func _ready():
    hero.animation_finished.connect(land)
    move(Vector2.ZERO, false, false, 0.0)

func land():
    jumping = false

var shimmer := 0
var clock := 0.0

func _process(delta):
    clock += delta
    if clock >= 0.16:
        clock -= 0.16
        shimmer = (shimmer + 1) % 6
        queue_redraw()

func _physics_process(delta):
    var input = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
    input.x += int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A))
    input.y += int(Input.is_physical_key_pressed(KEY_S)) - int(Input.is_physical_key_pressed(KEY_W))
    var jump = Input.is_key_pressed(KEY_SPACE)
    move(input.limit_length(), Input.is_key_pressed(KEY_SHIFT), jump and not jump_held, delta)
    jump_held = jump

func move(direction: Vector2, sprint: bool, jump: bool, delta: float):
    if direction.length_squared() > 0 and not jumping:
        facing = DIRECTIONS[posmod(roundi(direction.angle() / (PI / 4)), 8)]
    var action = "Idle"
    if direction.length_squared() > 0:
        action = "Run" if sprint else "Walk"
    if jump and not jumping:
        jumping = true
    if jumping:
        action = "Jump"
    var clip = action + "_" + facing
    if hero.animation != clip or not hero.is_playing():
        hero.play(clip)
    foot += direction * (96 if sprint else 52) * delta
    foot = foot.clamp(Vector2(50, 55), Vector2(334, 166))
    hero.position = foot.round()
    $Shadow.position = hero.position

# Draw the practice space on the same integer grid as the exported scene.
func box(x, y, w, h, color):
    draw_rect(Rect2(x, y, w, h), Color(color))

func _draw():
    var rng = RandomNumberGenerator.new()
    rng.seed = 517
    box(0, 0, 384, 216, "151d30")
    box(0, 0, 384, 193, "20536a")
    for i in range(340):
        box(rng.randi_range(0, 383), rng.randi_range(0, 192), rng.randi_range(1, 10), 1, "32798a" if i % 3 else "193e58")
    box(27, 25, 330, 163, "193849")
    box(27, 12, 330, 168, "354350")
    box(27, 12, 330, 161, "518570")
    box(31, 16, 322, 153, "579469")
    for i in range(720):
        box(rng.randi_range(32, 348), rng.randi_range(16, 168), 3, 1, "71a862" if i % 2 else "427b62")
    for j in range(6):
        for i in range(12):
            var x = 72 + i * 20
            var y = 44 + j * 17
            box(x, y, 20, 17, "667368")
            box(x, y, 19, 15, ["9b9c7c", "a6a080", "a4a485"][rng.randi_range(0, 2)])
            box(x + 1, y, 17, 1, "bcb291")
            if rng.randf() < 0.28:
                box(x + 9, y + 5, 4, 1, "888d74")
    for i in range(15):
        for y in [8, 171]:
            box(27 + 22*i, y, 21, 9, "364657")
            box(27 + 22*i, y, 21, 5, "82958b")
            box(27 + 22*i, y, 21, 1, "c2c6a9")
    for i in range(16):
        for x in [26, 349]:
            box(x, 16+10*i, 9, 9, "536371")
            box(x, 16+10*i, 2, 9, "859788")
    for i in range(84):
        var x = rng.randi_range(38, 54)
        if i%2:
            x = 384-x
        var y = rng.randi_range(51, 132)
        box(x-5,y,10,4,"224646")
        box(x-7,y-5,14,6,"246254")
        box(x-5,y-8,10,6,"378359")
        box(x-4,y-8,6,2,"8cbd61")
        box(x-5,y-6,2,2,"bcd76d")
    for x in [40, 344]:
        for y in [41, 166]:
            box(x-10,y-8,20,10,"30374b")
            box(x-7,y-21,14,14,"46596a")
            box(x-6,y-21,4,14,"607887")
            box(x-10,y-24,20,6,"30374b")
            box(x-10,y-24,20,2,"aab79b")
            var wind = [0,1,2,1,0,-1][(shimmer + y) % 6]
            box(x-5,y-31,10,7,"ee673d")
            box(x-3,y-33,7,8,"ff973d")
            box(x-2+wind,y-35-wind,4,6+wind,"ffb943")
            box(x-2,y-30+wind,4,6-wind,"fff0af")
            box(x+3-wind,y-39+wind,1,2,"fff0af")
    for i in range(62):
        var x = rng.randi_range(54,330)
        var y = rng.randi_range(23,37) + (124 if i%2 else 0)
        box(x,y,2,3,"296153")
        box(x-1,y,4,2,"f9c35c" if i%3 else "fce6cf")
