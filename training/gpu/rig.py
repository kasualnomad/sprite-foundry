"""Pixel layouts for guiding the sampler. Coordinates are relative to the collar."""

import numpy as np
from PIL import Image, ImageFilter, ImageOps

from poses import PALETTE, FACES, INK

PRESETS = (
    "stand",
    "wave",
    "back",
    "jump",
    "walk-right",
    "walk-left",
    "run-right",
    "run-left",
    "crouch-right",
    "crouch-left",
)
COATS = dict(scout="green", knight="silver", healer="teal", wizard="purple", noble="blue")


def preset(pose, role, coat=None, accent="gold", hair="brown", skin=0):
    """Compose the same landmarks for all seeds. Mirror the whole frame for left profiles."""
    if pose not in PRESETS:
        raise ValueError("Unknown pose")
    paint = PALETTE[coat or COATS[role]]
    trim = PALETTE[accent]
    colors = {
        "x": INK,
        "c": paint[2],
        "d": paint[1],
        "l": paint[3],
        "s": trim[2],
        "t": trim[1],
        "g": PALETTE["gold"][2],
        "w": PALETTE["gold"][3],
        "h": PALETTE[hair][2],
        "a": PALETTE[hair][1],
        "p": FACES[skin][3],
        "f": FACES[skin][2],
        "b": PALETTE["brown"][1],
        "B": PALETTE["brown"][2],
        "k": PALETTE["black"][1],
        "i": PALETTE["white"][3],
    }
    canvas = Image.new("RGBA", (48, 48))

    def part(x, y, rows):
        for j, line in enumerate(rows.split()):
            for i, token in enumerate(line):
                if token != ".":
                    canvas.putpixel((24 + x + i, 24 + y + j), colors[token])

    action = pose.split("-")[0]
    side = "-" in pose
    back = pose == "back"
    # Feet, bent knees, torso, far arm, and scarf. Draw the near arm over them.
    if side:
        if action == "crouch":
            # Kneeling with the front thigh up and trailing boot flat on the ground.
            part(
                -12,
                0,
                """
                .......ddddcccc...kkkk
                ......ddcccccd...kkccck
                .....ddcccccdxxxkkkccdk
                ...bb.dddddkkkkkkkkbbbk
                ..bBBbxkkkkkkkkkk..bBBb
                ..bBbbbbkkkkkkx....bBBBBb
                ..bbbbbbbbbbbb.....bbbbbb
            """,
            )
            part(-11, -3, "sss...ss .sssssst ..tttss ......tt")
            part(-5, 0, "..ddcccc .ddcccdx ddcddxx. .dddbbbx ..xxBBBBx .....ffppx .....ffppp")
            head = 4
        elif action == "run":
            part(
                -12,
                0,
                """
                ........ddcccccccc...ffp
                .......ddcccccccddcccfpp
                ......ddcccccccd..dddff
                ..b..ddbbbbbgcd
                .BBb.ddccccddkkkkkkk
                .bBb..dcdkkkxxxkkkkk
                .bBbbkkkkkk.....kkkb
                ..bbkkkkkk......bBBb
                ................bBBBbb
                ................bbbbbb
            """,
            )
            part(-12, -4, "ss......ss. .ssss..ssss .ttssssssst ...ttttttss")
            part(-10, -1, ".....xxxxcc ...xcccccdd ..xccddddd. xffbbxxx.. fppbb ffpp")
            head = 3
        else:
            part(
                -10,
                0,
                """
                ......ddcccccc
                .....dddccccccdd
                .....ddccccccddcc
                ....dddbbbbgb.xccfpp
                ....dddcccccdd.xxffp
                .....dddcddkkkk
                ....kkkkkk.kkkkk
                ...kkkkk....kkkb
                ..bBBb......bBBb
                .bbbBb......bBBBBb
                .bbbbb......bbbbbb
            """,
            )
            part(-10, -1, "ss....sss. .ssssssst ...ttttss")
            part(-7, 0, "....xccc ...xcccd ..xccdd .xbbxx. ffpp fffp")
            head = 1
        part(head - 4, -1, "sssssssss ttttssssg")
    else:
        head = 0
        if pose == "jump":
            part(
                -9,
                4,
                ".kkk..kkkkkkkk .bBkkkkk..kkkkk bBBkkk......kbBb bbb.........bBBBb ............bbbbb",
            )
        else:
            part(
                -6,
                5,
                "..kkkkkkkkk ..kkkk.kkkk ..kkk...kkk .bBBb...bBBb bBBBb...bBBBb bbbbb...bbbbb",
            )
        part(-5, 0, ".dcccccccd. .dcccccccd. .dcccccddd. .bbbbggbbb. dccccccccdd dddccccdddd")
        if pose in ("wave", "jump"):
            part(-12, -6, ".p.p ppppf fpppf .ppf .bbbx ..dcd ..dcccx ...dcccc ....ddccd ......dd")
        else:
            part(-8, 0, "...dcc ..cccd .ccd. .bbx. ffpp. ffp..")
        part(4, 0, "cc... cccd. .dccd ..xbb ..pff. ..ppf")
        part(-4, -1, "sssssssss ttttsssst")
        if back:
            part(-4, 0, ".xxxxxxx. xBBBBBBBx xbbbbbbbx xbbbgBBbx xBBBwBBBx xBbbbbbbx .xxxxxxx.")
            if role == "healer":
                part(6, 4, "..xx. .x..x xggggx xgwwgx xgwigx xgwwgx .bbbb")
            if role == "knight":
                part(5, 0, ".ggggg. gdddddg gdclcdg gdllldg gdclcdg .gdcdg. ..ggg..")
    # The face, hood and headgear share an anchor. Rear views have no skin or eye marks.
    x = head
    if side:
        part(
            x - 6,
            -10,
            """
            ...hhhhhhhh
            ..hhhhhhhhhh
            .hhhhhhhhhhhh
            hhhhhhhaaaaff
            hhhhhhfffpppp
            ahhhfpfpppxpp
            .ahhffppppxppp
            .aahahffppppp
            ..aaahhfffff
        """,
        )
        if role == "knight":
            part(x - 1, -4, "....fxpp .ahhhhhhh ..ahhhhh ...ahhh")
        if role == "scout":
            part(x - 6, -6, "ff..f. .fffp. ..ff..")
    elif back:
        part(
            -6,
            -10,
            "..hhhhhhhh. .hhhhhhhhhhh hhhhhhhhhhhhh hhhhhhhhhhhhh ahhhhhhhhhhha ahhhhhhhhhhaa .ahhhhhhhhaa .aahhhhhhaaa ..aaaaaaaaa",
        )
    else:
        part(
            -6,
            -10,
            """
            ...hhhhhhh
            .hhhhhhhhhhh
            hhhhhhhhhhhhh
            ahhahhaahahha
            hhffffpppffhh
            hpfpxpppxppph
            affpxpppxpffa
            .affpppppffa.
            ...fffffff
        """,
        )
    if role == "wizard":
        part(
            x - 8,
            -13,
            """
            ....ccccc
            ...ccllcccc
            .....ccccccc
            ....dcccccccc
            ....ttsssgwss
            ..ddcccccccccccd
            dcccccccccccccccd
            .xxxxxxxxxxxxxxx
        """,
        )
    elif role == "scout":
        part(
            x - 7,
            -12,
            """
            .ccccccccc
            .dcccllccccc
            ..dcccccccccc
            .ddccccccccccc
            .dcccccccccccc
            .dccccxxxxxxxx
            .ddccc
            .ddccd
            ..ddd
        """,
        )
    elif role == "knight":
        part(
            x - 7,
            -13,
            """
            ...ssssss
            .ssstttsss
            sst..ccccc
            st..cllccccc
            ...cccccccccc
            ..dccclccccccd
            ..dcccccggcccd
            ..dddxxxxxxxxx
            ..ddcc
            ..ddcc
            ...ddc
        """,
        )
    elif role == "noble":
        part(x - 5, -13, ".....g g....w....g gg..ggg..gg ggggggggggg gwwggsggggg bbbbbbbbbbb")
    else:
        part(x - 6, -11, "...hhhhhhh.. .hhhhhhhhhhh hhhhhhhhhhhhh hhhssssssgsss ahhhh")
        if side:
            part(x - 10, -10, "...hhhh .hhhhhha hhhhaass hhhha.sa .ahha .ahh .ahh ahh ah")
    if not side and not back and role in ("scout", "knight"):
        part(-5, -6, "ccfffffffcc")
        part(-5, -5, "cfpxpppxpfc dfpxpppxpfd")
    if back:
        if role in ("knight", "scout"):
            part(-5, -8, "ccccccccccc dcccccccccd dcccccccccd dcccccccccd .ddddddddd")
        part(-4, -2, ".aaaaaaaa sssssssss")
        if role == "healer":
            part(-8, -7, "ff.............ff .ff...........ff")
            part(
                -5,
                -8,
                "..ahhhhhha .ahhhhhhha aahhhhhhaa .aahhhhaa. ...agggg.. ...ahhha.. ..ahhhha.. ..ahhha... .ahhha.... ..aaa.....",
            )

    border = Image.new("RGBA", canvas.size, INK)
    border.putalpha(canvas.getchannel("A").filter(ImageFilter.MaxFilter(3)))
    border.alpha_composite(canvas)
    pic = border.crop(border.getbbox())
    if max(pic.size) > 28:
        raise ValueError(f"Pose exceeds 2 px margin: {role} {pose} {pic.size}")
    frame = Image.new("RGBA", (32, 32))
    baseline = 27 if pose == "jump" else 30
    frame.paste(pic, ((32 - pic.width) // 2, baseline - pic.height), pic)
    return np.array(ImageOps.mirror(frame) if pose.endswith("left") else frame)
