"""Draw Repfolio's HIIT illustrations in 240-unit artboards.

Edit the poses below or the shared primitives, then run this module directly.
No runtime or build-time dependency. See docs/hiit-illustrations.md.
"""

import argparse
from contextlib import contextmanager
from math import atan2, degrees, dist
from pathlib import Path

OUTPUT = Path(__file__).resolve().parents[1] / "app"
artwork = {}
parts = []
level = 1
ink = "#101F3F"
slate = "#405B82"
edge = "#7795BA"
ice = "#D3E6FF"
white = "#FFFFFF"
blue = "#1552DC"
sky = "#408DFF"
azure = "#72CCFF"
mint = "#52EDD8"

# Equally spaced colour stops. Radial light gives the shell volume, linear
# gradients keep equipment edges distinct. Emit only the paints a pose uses.
shell_paints = {
    "ceramic": "FFFFFF FFFFFF E3F4FF B4D5FB 6598D5",
    "mist": "E2F4FF C9E8FF 96C7F4 679CDA 39689F",
    "steel": "99C2EE 76A3D3 5083B9 2D5A91 1E3D6C",
    "glass": "4679B1 204C82 0C2C5D 091D43 124979",
    "coat": "D3FDFF 89EFFF 47C6FF 1789F5 1554C7",
    "lower": "97E5FF 53C5FF 2AA5FF 1771DF 1941A3",
    "shade": "89DCFF 54B6FB 308EEA 2463C4 173D91",
    "signal": "FFFFFF BBFFFF 65FFF1 3FF6E1 36D8E1",
    "port": "58CBFF 268BFF 1664F9 144AC7 162D89",
}
equipment_paints = {
    "night": "394E76 14274B 0B193A",
    "alloy": "94B5D7 4D6D95 294263",
    "rubber": "34517B 182F55 0F1D3D",
    "lake": "6DFFF0 08C7C2 007E9E",
    "ball": "FFB441 FF7025 C42C19",
}


def gradients(drawing):
    defs = []
    for tag, direction, palette in (
        ("radialGradient", 'cx=".32" cy=".19" r=".92"', shell_paints),
        ("linearGradient", 'x2=".65" y2="1"', equipment_paints),
    ):
        for name, stops in palette.items():
            if f"url(#{name})" not in drawing:
                continue
            colors = stops.split()
            values = "".join(
                f'<stop offset="{i / (len(colors) - 1):g}" stop-color="#{color}"/>'
                for i, color in enumerate(colors)
            )
            defs.append(f'    <{tag} id="{name}" {direction}>{values}</{tag}>\n')
    return "".join(defs)


def num(x):
    return f"{x:.2f}".rstrip("0").rstrip(".")


def add(s):
    parts.append("  " * level + s)


@contextmanager
def group(t="", layer=""):
    global level
    add("<g" + (f' id="{layer}"' if layer else "") + (f' transform="{t}"' if t else "") + ">")
    level += 1
    try:
        yield
    finally:
        level -= 1
        add("</g>")


def transform(x, y, a=0, s=1, h=None):
    """Position first, then pitch (degrees), uniform scale and optional independent height."""
    return (
        f"translate({num(x)} {num(y)})"
        + (f" rotate({num(a)})" if a else "")
        + (
            f" scale({num(s)}" + (f" {num(h)}" if h is not None else "") + ")"
            if s != 1 or h is not None
            else ""
        )
    )


def link(a, b, length, w=1, flip=1):
    """Place a tapered part along two projected joints. Mirror across its long axis."""
    x, y = a
    u, v = b
    return transform(x, y, degrees(atan2(x - u, v - y)), w * flip, dist(a, b) / length)


def paint(c):
    return c if c.startswith("#") or c == "none" else f"url(#{c})"


def path(c, d):
    add(f'<path fill="{paint(c)}" d="{d}"/>')


def line(c, w, d, cap="round"):
    add(
        f'<path fill="none" stroke="{paint(c)}" stroke-width="{w}" stroke-linecap="{cap}" stroke-linejoin="round" d="{d}"/>'
    )


def dot(c, x, y, r):
    add(f'<circle fill="{paint(c)}" cx="{x}" cy="{y}" r="{r}"/>')


def oval(c, x, y, a, b):
    add(f'<ellipse fill="{paint(c)}" cx="{x}" cy="{y}" rx="{a}" ry="{b}"/>')


def ring(c, x, y, r, w):
    add(f'<circle fill="none" stroke="{paint(c)}" stroke-width="{w}" cx="{x}" cy="{y}" r="{r}"/>')


def rect(c, x, y, w, h, r=0):
    add(f'<rect fill="{paint(c)}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>')


def start():
    global level
    parts.clear()
    level = 1


def save(name, t=""):
    """Apply the optical fit to the full pose, including all its props."""
    s = "\n".join(("  " if t else "") + part for part in parts)
    if t:
        s = f'  <g transform="{t}">\n' + s + "\n  </g>"
    defs = gradients(s)
    artwork[name] = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">\n  <defs>\n'
        + defs
        + "  </defs>\n"
        + s
        + "\n</svg>\n"
    )


def floorline(x, y, r):
    oval("#BFD1EB", x, y, r, 4)
    oval("#95B1D9", x, y, round(r * 0.61, 2), 2)


# Character parts. Paint far limbs before the shell and near limbs after it.
def mark(x, y, s, c, a=0, mirror=False):
    # Silver Ink launcher, same three asymmetric faces as scripts/icons.py.
    with group(transform(x, y, a, -s, s) if mirror else transform(x, y, a, s)):
        path(c, "M-35-11L-21-17H-17V21L-31 27H-35ZM-9-27L5-33H9V24L-5 30H-9ZM17-12L31-18H35V20L21 26H17Z")


def head(x, y, a=0, s=1, flip=1):
    with group(transform(x + flip, y - 1, a, 0.91 * s * flip, 0.91 * s), "profile"):
        path("steel", "M-33-1C-33-21-22-29-1-29C19-29 32-23 32-3C32 14 23 26 1 26C-19 26-33 20-33-1Z")
        path(
            "ceramic", "M-31.5-2C-31.5-20-22-28-1-28C19-28 31-22 31-3C31 14 21 23 1 23C-19 23-31.5 17-31.5-2"
        )
        path("#9CC9F1", "M-31-1L-14-4Q-8-17 5-19Q-12-19-18-9L-31-5Z")
        path(white, "M-25-14Q-18-28 8-25Q-13-23-25-14")
        path("steel", "M-19-1Q-17-17 5-18Q34-20 33-4C33 13 21 19 7 19Q-19 19-19-1")
        path("glass", "M-17-1Q-16-15 6-16Q33-18 32-4C32 11 21 16 7 16Q-17 16-17-1")
        path("#4676AB", "M-13-2Q-12-14 17-14Q-4-12-13-2")
        path("#366FA2", "M-4 12Q12 17 25 9Q18 17-4 12")
        path(ice, "M-6-11Q-4-13 4-13L-2-12Z")
        for x0, y0 in [(1.5, -0.4), (20, -1.4)]:
            with group(transform(x0, y0, 7)):
                rect("signal", -3.3, -6.4, 6.6, 12.8, 3.3)
                rect(white, -1.9, -5, 2.9, 2.7, 1.35)
        path("port", "M-31-6L-26-7Q-15-7-15 4Q-15 17-26 16L-31 14Z")
        oval("steel", -27, 4, 9.6, 10.3)
        oval("coat", -27.2, 3.5, 8.9, 9.5)
        oval("ceramic", -27.8, 3.7, 7.5, 8.1)
        # Counter the helmet reflection so the asymmetric badge keeps its handedness.
        mark(-27.8, 3.8, 0.14, blue, mirror=flip < 0)


def torso(a, b, w=1, flip=1):
    with group(link(a, b, 68, w, flip), "shell"):
        path("steel", "M-18 31H17L18 52C28 72 13 83-2 83Q-25 83-21 62L-16 56Z")
        path("shade", "M-19 63L18 55Q22 78 2 80Q-16 84-19 63Z")
        path("steel", "M-23 39C-32 13-30-11-10-12L4-12C26-11 30 18 22 37Q20 49 14 51Q-12 65-23 39Z")
        path("coat", "M-21 38C-31 12-29-10-10-11L4-11C24-10 29 18 21 36Q19 47 13 50Q-11 63-21 38")
        path(ice, "M-26 16Q-30-5-9-11Q-26-5-26 16")
        path("ceramic", "M-23 39Q1 43 24 27L23 36Q0 49-19 47Z")
        path(mint, "M-18 50Q6 50 21 40L18 45Q6 56-15 54Z")
        path("#7BC7FF", "M-16 59Q1 62 17 51L17 53Q6 62-16 62Z")


def neck(a, b, w=1):
    with group(link(a, b, 24, w)):
        path("steel", "M-10 7L9 8 9 20 14 23Q4 29-14 24L-9 20Z")


def shoe(a, angle, s=1, far=False, flip=1):
    with group(transform(*a, angle, s * flip, s)):
        path("steel", "M-11-5L9-9 25 0Q31 3 29 11Q24 16 9 15H-8Q-14 14-11-5")
        path("shade" if far else "lower", "M-11-3Q-9-12 0-9L9-10 17-3Q30-2 29 7Q25 11 10 11L-11 9Z")
        path(white, "M-11 7Q18 11 29 5L29 10Q20 15-11 11Z")
        path(mint, "M-11 5Q12 9 27 5Q17 11-11 8Z")
        path(white, "M-4 1L3-6 8-6 2 1ZM5 2L10-5 14-3 11 2Z")


def leg(h, k, a, angle, s=1, far=False, flip=1, foot=None):
    """Hip, knee, ankle, shoe pitch in degrees. Far limbs use cooler values."""
    with group(link(k, a, 54, s, flip), "shin-far" if far else "shin"):
        path("steel", "M-10 0C-8-13 11-12 11 0Q15 26 8 51L7 55H-7L-10 37Q-14 21-10 0")
        path("mist" if far else "ceramic", "M-11 16Q-11 6 1 6Q12 6 11 20L8 44-8 47Z")
        path("port", "M-10 36L10 32 9 43-9 47Z")
        path(mint, "M-10 36L10 32 10 36-9 40Z")
    shoe(a, angle, s, far, foot or flip)
    with group(link(h, k, 56, s, flip), "thigh-far" if far else "thigh"):
        path("steel", "M-16 0C-13-23 16-19 17 1Q19 19 11 54Q7 68-9 59C-14 49-20 17-16 0")
        path("shade" if far else "lower", "M-15 0C-12-21 15-17 16 1Q17 19 10 48Q6 57-10 51C-14 32-17 20-15 0")
        if not far:
            path(ice, "M-13 24Q-9 31 12 30Q-3 34-12 29Z")
            path(mint, "M-12 31Q-7 34 3 34L-11 35Z")


def hand(a, angle=0, s=1, far=False, extended=False):
    with group(transform(*a, angle, s)):
        if extended:
            path("shade" if far else "lower", "M-7-3Q-3-7 5-4L11 4Q13 9 8 8L6 6 6 15Q5 22-2 18Q-9 12-7-3")
            path(azure, "M-5 1Q-6 8-2 13L-3 7Z")
            path(blue, "M1 18L0 10 3 18Z")
        else:
            path("steel", "M-9-2Q-5-9 3-6Q12-5 10 6Q9 16-2 14Q-12 12-9-2")
            path("shade" if far else "lower", "M-8-1Q-6-7 3-5Q11-4 9 6Q8 14-2 12Q-10 10-8-1")
            path("#1B58B5", "M-5 4Q1 7 9 3Q5 9-5 4M-4 8Q1 11 7 8Q3 13-4 8")
            path(ice, "M-6 0Q-5-4 3-4Q-2-3-6 0")


def arm(a, b, c, s=1, far=False, flip=1, extended=False, grip=True):
    """Shoulder, elbow and wrist. Use grip=False to layer a hand over a prop."""
    with group(link(a, b, 41, s, flip), "arm-far" if far else "arm"):
        path("steel", "M-12 1C-12-16 14-14 13 3Q12 16 9 41C8 52-9 52-9 41Z")
        path("shade" if far else "coat", "M-11 1C-10-14 13-13 12 3Q11 19 8 35Q1 40-8 36Z")
        path("port", "M-9 28L9 23 8 32Q2 37-9 34Z")
        path(mint, "M-9 28L9 23 9 26-9 31Z")
        if not far:
            path(white, "M-9 6Q-9-7 4-7Q-6-5-9 6")
    with group(link(b, c, 38, s, flip), "forearm-far" if far else "forearm"):
        path("steel", "M-10 2C-8-7 9-7 10 2Q13 13 8 33H-8Q-13 12-10 2")
        path("mist" if far else "ceramic", "M-9 3Q-8-4 1-4Q11-4 10 10L8 25-7 28Q-11 16-9 3")
        path("port", "M-9 24L9 21 8 34H-8Z")
        path(mint, "M-9 24L9 21 9 25-9 28Z")
    if grip:
        hand(c, degrees(atan2(b[0] - c[0], c[1] - b[1])), s, far, extended)


def body(a, b, d, angle=0, s=1, flip=1):
    """Shoulder centre, pelvis, head centre and independent head pitch."""
    torso(a, b, s, flip)
    neck(d, a, s)
    head(*d, angle, s, flip)


# Running and ergometers
def draw_sprint():
    start()
    floorline(113, 229, 84)
    path("#85AFEF", "M10 102L49 96 47 102ZM27 112L43 108 41 112Z")
    path(sky, "M29 46L112 40 105 46ZM9 56L55 53 49 56Z")
    arm((135, 66), (171, 95), (204, 65), 1.08, True, extended=True)
    leg((96, 133), (65, 172), (39, 194), 47, 1.12, True)
    leg((100, 133), (161, 121), (143, 179), 29, 1.12)
    body((134, 65), (98, 133), (159, 37), 12, 1.12)
    arm((125, 66), (69, 64), (60, 107), 1.1, flip=-1, extended=True)
    save("sprint", transform(7, 10, 0, 0.925))


def fan(x, y, r, blades=10):
    with group(transform(x, y, 0, r / 40), "turbine"):
        dot("rubber", 0, 0, 40)
        ring(ink, 0, 0, 36, 3)
        dot("#DCEBFF", 0, 0, 32)
        for i in range(blades):
            with group(f"rotate({num(i * 360 / blades)})"):
                path("alloy", "M-2-5Q-13-18-10-30L0-32Q-2-21 3-5Z")
        ring(slate, 0, 0, 32, 2)
        ring(azure, 0, 0, 34, 1.6)
        dot(ink, 0, 0, 10)
        dot(mint, 0, 0, 5)


def rail(d, w=7):
    line(ink, w, d)
    line(slate, w * 0.35, d)


def footbar(x, y, w):
    rect(ink, x, y, w, 8, 3)
    rect(slate, x + 3, y + 1, w - 6, 2, 1)


def console(x, y, a=0):
    with group(transform(x, y, a)):
        rect(ink, -12, -9, 24, 18, 3)
        rect(azure, -9, -6, 18, 11, 1)
        path(blue, "M-9 5L2-6H9V5Z")
        line(mint, 1.8, "M-6 1H-3L0-3 2 2 4 0H7")


def draw_rower():
    start()
    floorline(118, 198, 101)
    footbar(14, 189, 26)
    footbar(176, 189, 46)
    rail("M27 191L24 168M186 193L162 143 199 164 210 192", 10)
    rect("alloy", 10, 163, 171, 11, 3)
    rect(ink, 11, 169, 161, 6, 2)
    rect(azure, 18, 164, 122, 2, 1)
    rail("M196 150L178 93 156 84", 5)
    console(158, 83, 13)
    fan(199, 149, 32, 9)
    path("night", "M127 166L156 134 160 141 146 172 127 174Z")
    line(ink, 9, "M135 168L151 134")
    rect(ink, 33, 151, 51, 10, 4)
    dot(slate, 44, 162, 5)
    dot(slate, 71, 162, 5)
    leg((57, 137), (107, 118), (130, 147), -67, 0.96, True)
    arm((51, 81), (88, 100), (118, 98), 0.96, True)
    leg((50, 137), (97, 126), (127, 154), -64, 1.03)
    body((39, 80), (50, 137), (43, 48), -2, 1.0)
    line(ink, 3, "M112 104L199 126")
    line(ink, 6, "M105 112L126 95")
    arm((39, 83), (71, 109), (107, 108), 1.04)
    line(ink, 6, "M109 112L102 119")
    line(blue, 5, "M145 149L131 143")
    path(sky, "M11 124L26 121 26 124ZM8 132L22 129 22 132Z")
    save("rower", transform(1, 4))


def draw_ski_erg():
    start()
    floorline(118, 222, 91)
    footbar(27, 213, 187)
    path("alloy", "M154 214L182 31 198 28 205 214Z")
    path(ink, "M178 200L189 32H198L211 213H200L193 101 189 190Z")
    path(ice, "M174 182L190 43 189 116 185 183Z")
    rail("M189 41L175 25H210L197 37", 10)
    for x in (175, 210):
        dot(ink, x, 25, 10)
        dot(sky, x, 25, 5)
    fan(181, 179, 32)
    console(194, 97, 7)
    line(ink, 3.2, "M210 25L155 128M175 25L120 145")
    leg((51, 130), (93, 161), (79, 202), 0, 0.94, True)
    leg((46, 132), (63, 166), (36, 201), 0, 1)
    arm((93, 92), (136, 94), (151, 125), 0.92, True)
    body((94, 89), (48, 131), (109, 70), 40, 1)
    arm((88, 86), (80, 122), (115, 142), 1)
    line(ink, 6, "M114 143L128 152M149 130L164 137")
    path(sky, "M134 157L146 141 139 157ZM116 178L131 158 126 178Z")
    save("ski-erg", transform(1, 4, 0, 0.96))


def saddle(x, y):
    with group(transform(x, y)):
        rail("M2 2L15 46", 9)
        path(ink, "M-18-6Q-14-10 3-7L24-5Q31-1 22 2L-10 5Q-21 5-18-6")
        path(edge, "M-15-6L7-5-13-3Z")


def pedal(x, y):
    rect(ink, x - 12, y, 26, 6, 2)
    rect(mint, x - 6, y + 1, 12, 2, 1)


def crank(x, y, a, r):
    with group(transform(x, y, a)):
        dot("night", 0, 0, 19)
        ring(sky, 0, 0, 14, 2)
        line(ice, 5, f"M0 0V{r}")
        dot(ink, 0, 0, 5)


def bike_base():
    floorline(119, 219, 88)
    footbar(26, 208, 42)
    footbar(151, 208, 61)
    rail("M45 208L166 208 184 204", 8)


def draw_bike():
    start()
    bike_base()
    rail("M44 207L75 135 160 130 103 174 72 138", 11)
    rail("M187 206L162 137 181 87", 9)
    line(sky, 5, "M82 139L153 134")
    saddle(61, 114)
    line(ink, 9, "M174 99L204 95Q225 92 216 77L197 76M177 99L174 83")
    dot("night", 161, 171, 35)
    ring(sky, 161, 171, 29, 6)
    ring(azure, 161, 171, 25, 2)
    dot("alloy", 161, 171, 16)
    path(azure, "M168 151Q187 161 180 180Q180 162 168 151")
    line(ink, 8, "M161 170L101 172")
    mark(161, 171, 0.24, ice)
    line(slate, 6, "M101 172L116 147")
    leg((69, 97), (120, 94), (105, 135), 0, 0.89, True)
    pedal(116, 146)
    arm((125, 60), (145, 97), (176, 92), 0.91, True)
    crank(101, 172, 32, 29)
    leg((65, 99), (104, 140), (75, 182), 6, 0.99)
    pedal(86, 196)
    body((122, 59), (65, 98), (146, 42), 18, 1)
    arm((119, 60), (155, 81), (194, 77), 1.0)
    path(sky, "M181 119L198 113 194 119ZM193 128L212 122 208 128Z")
    save("bike", transform(0, 0))


def draw_assault_bike():
    start()
    bike_base()
    rail("M41 207L68 122 90 176 165 141 175 208", 10)
    saddle(51, 114)
    line(ink, 9, "M148 167L133 111 179 16")
    line(blue, 10, "M179 16L162 52")
    line(slate, 5, "M88 171L97 144")
    leg((59, 97), (109, 102), (88, 134), -5, 0.9, True)
    pedal(97, 144)
    arm((84, 56), (128, 48), (169, 37), 0.94, True)
    fan(171, 147, 60, 8)
    ring(slate, 171, 147, 37, 1.7)
    line("rubber", 12, "M88 171L171 147")
    crank(88, 171, 18, 28)
    leg((56, 98), (95, 139), (68, 182), 9, 0.98)
    pedal(79, 197)
    body((75, 54), (55, 99), (84, 34), 8, 0.96)
    rail("M171 147L128 110 120 52", 10)
    line(ink, 12, "M120 52L125 79")
    dot(sky, 128, 110, 6)
    dot(mint, 171, 147, 7)
    arm((76, 54), (87, 92), (122, 67), 1)
    path(
        sky,
        "M165 71Q206 65 202 48Q199 39 188 49Q196 31 207 45Q221 68 165 71Z M181 81Q216 77 220 59Q227 79 181 81Z",
    )
    save("assault-bike", transform(2, 5, 0, 0.97))


# Handle pivot is local (0, -10), bell base is (0, 50).
def kettlebell(x, y, a=0, s=1):
    with group(transform(x, y, a, s), "bell"):
        line(ink, 7, "M-12 21C-18 13-24-8-11-10Q0-12 11-10C24-8 18 13 12 21")
        line(slate, 2, "M-17 2Q-19-9-10-10L8-10")
        path("rubber", "M-12 49C-33 36-19 12-5 13L5 13C19 12 33 36 12 49Z")
        path("lake", "M-10 44C-25 35-16 15-3 15L3 15C17 15 24 35 10 44Z")
        path(white, "M-15 32Q-15 19-4 19Q-11 23-15 32")
        mark(0, 31, 0.215, ink)
        path(ink, "M-13 46H13V50H-13Z")


def sweep(d, accent=sky):
    path(accent, d)


def draw_kettlebell_swing():
    start()
    floorline(110, 222, 70)
    sweep("M122 176Q187 151 198 89L204 92Q189 157 122 176")
    sweep("M163 166Q194 146 203 120L209 121Q198 148 163 166", azure)
    leg((87, 121), (112, 164), (124, 210), 0, 0.98, True)
    leg((83, 121), (72, 169), (60, 211), 0, 1.02)
    arm((109, 59), (147, 54), (170, 57), 0.98, True)
    body((103, 59), (85, 121), (114, 31), 4, 1.01)
    kettlebell(184, 66, -77, 1.01)
    arm((97, 62), (139, 69), (170, 70), 1.04)
    save("kettlebell-swing", transform(-2, 11, 0, 0.95))


def draw_single_arm_kettlebell_sit_up():
    start()
    floorline(117, 203, 101)
    leg((95, 184), (150, 146), (184, 187), 0, 1.07, True)
    arm((57, 127), (99, 141), (137, 124), 1, True, extended=True)
    leg((88, 183), (130, 141), (166, 190), 2, 1.1)
    body((49, 124), (89, 182), (39, 87), -16, 1.07)
    arm((65, 127), (88, 82), (96, 36), 1.06, grip=False)
    kettlebell(102, 39, -25, 1.05)
    hand((96, 36), 192, 1.06)
    sweep("M143 70Q176 82 181 117L174 111Q168 87 143 70")
    sweep("M145 87Q161 94 165 111L158 106Q155 96 145 87", azure)
    save("single-arm-kettlebell-sit-up", transform(5, 0))


def draw_kettlebell_plank_pull_through():
    start()
    floorline(87, 205, 46)
    oval("#BFD1EB", 204, 145, 21, 2)
    oval("#BFD1EB", 185, 187, 26, 2.5)
    oval("#BFD1EB", 32, 174, 20, 2)
    leg((120, 93), (163, 108), (213, 119), -54, 0.92, True, -1)
    arm((61, 75), (48, 117), (41, 163), 1, True, grip=False)
    with group(transform(0, -4)):
        path("shade", "M34 161L46 163 48 173Q48 178 43 178H14Q9 175 15 173L27 169Z")
        path(ice, "M26 170L36 166 39 168Z")
        line("#194D98", 1.35, "M14 176H29M19 173H29M24 171L30 170")
    leg((116, 99), (157, 127), (198, 161), -41, 1, False, -1)
    torso((66, 78), (119, 96), 1.17, -1)
    neck((42, 89), (66, 78), 1.07)
    head(39, 89, -41, 1.08, -1)
    kettlebell(79, 153, 2, 1.01)
    arm((81, 92), (111, 120), (85, 143), 1.05)
    sweep("M151 149L122 180 132 182 104 191 110 163 115 173Z")
    sweep("M119 166L137 145 129 149Z", azure)
    save("kettlebell-plank-pull-through", transform(7, -1, 0, 0.98))


def draw_kettlebell_russian_twist():
    start()
    floorline(117, 205, 91)
    sweep(
        "M16 78C25 31 137 3 197 42C236 68 204 88 141 85L149 95 118 80 150 65 141 76C190 81 224 69 192 48C133 15 36 43 16 78"
    )
    sweep("M154 90Q195 91 212 75L206 85Q187 95 154 90", azure)
    leg((124, 184), (162, 116), (201, 129), -56, 1.04, True)
    leg((108, 188), (134, 126), (181, 147), -45, 1.13)
    arm((68, 111), (18, 116), (29, 138), 1.1, True, grip=False)
    torso((79, 112), (114, 185), 1.3, -1)
    neck((65, 82), (79, 112), 1.1)
    head(65, 82, -14, 1.12, -1)
    kettlebell(44, 151, 5, 1.05)
    hand((32, 136), -15, 0.99, True)
    arm((99, 103), (96, 145), (56, 144), 1.11)
    save("kettlebell-russian-twist", transform(8, 5, 0, 0.97))


# Jump and footwork poses
def draw_box_jump():
    start()
    floorline(120, 223, 82)
    with group("translate(-96 -6) scale(1.42 1.02)", layer="plyo"):
        path(ink, "M132 157L163 142 223 147 223 215 192 229 132 222Z")
        path("alloy", "M133 158L193 163V228L133 221Z")
        path("night", "M193 163L222 149V214L193 228Z")
        path(sky, "M132 157L163 142 223 147 193 163Z")
        path(azure, "M132 157L193 161 223 147 193 165Z")
        line(ink, 6, "M153 178L173 180")
        mark(161, 202, 0.41, mint, 5)
        line(edge, 3, "M202 176L214 170")
    sweep("M25 199Q31 151 75 127L71 136Q40 157 25 199")
    sweep("M43 190Q51 154 85 137L80 145Q59 158 43 190", azure)
    leg((78, 103), (142, 85), (125, 117), -9, 0.99, True)
    arm((113, 58), (167, 61), (196, 27), 1, True, extended=True)
    leg((69, 103), (122, 91), (103, 126), -6, 1.06)
    body((107, 53), (73, 104), (126, 38), 23, 0.99)
    arm((97, 55), (139, 86), (180, 73), 1.06, extended=True)
    save("box-jump", transform(-2, 3, 0, 0.98))


def draw_burpee_broad_jump():
    start()
    floorline(119, 220, 86)
    # Muted previous phase. Keep the low silhouette separate from the jumper.
    with group(transform(20, 144, 0, 0.63), "takeoff"):
        path(
            "#628BC7",
            "M5 81L9 64Q10 59 20 58L52 49 76 40Q85 35 105 41L122 41Q139 37 150 46L164 49 164 60 147 58 130 62 142 79H155Q160 80 160 87H133L113 63 85 57 64 63 22 70 16 87H6Q1 87 5 81Z",
        )
        rect("#6796D7", 157, 37, 40, 39, 16)
        path("#204E98", "M165 59Q181 50 196 54Q198 74 183 74Q169 73 165 59")
        line("#AEFFF7", 3, "M179 64L180 69M188 62L189 67")
        path("#B9DAFF", "M99 39Q90 46 88 57L80 58Q82 47 90 38Z")
        path("#A7CAEF", "M25 57L53 48 57 63 23 70ZM120 72L132 67 141 78 132 85Z")
        line("#9FBEE9", 4, "M0 92H191")
    sweep("M16 158Q23 75 94 52L84 65Q32 89 16 158")
    sweep("M35 157Q43 111 81 86L76 97Q50 119 35 157", azure)
    leg((106, 100), (157, 116), (182, 159), -23, 0.95, True)
    arm((138, 49), (182, 54), (207, 31), 0.92, True, extended=True)
    leg((102, 105), (147, 129), (163, 175), -13, 1.02)
    body((136, 53), (104, 103), (151, 32), 9, 0.94)
    arm((126, 54), (165, 82), (205, 70), 0.98, extended=True)
    save("burpee-broad-jump", transform(2, 9, 0, 0.97))


def draw_ladder_drill():
    start()
    floorline(120, 220, 88)
    # laid flat agility ladder, receding
    with group(transform(22, 1, 0, 0.89, 0.99), layer="rungs"):
        path(ink, "M13 220L145 122H152L25 226ZM111 224L201 122H208L124 228Z")
        for x, y, u, v, j in [
            (33, 209, 132, 211, 10),
            (66, 184, 154, 185, 9),
            (93, 164, 171, 165, 8),
            (116, 147, 186, 148, 7),
            (136, 132, 200, 133, 6),
        ]:
            path("#2464E4", f"M{x} {y}L{u} {v}l-5 {j}L{x - 10} {y + j}Z")
            line(azure, 2, f"M{x} {y}L{u} {v}")
    arm((111, 65), (78, 100), (54, 78), 0.91, True)
    leg((126, 115), (163, 111), (154, 150), -6, 0.97, True)
    leg((110, 118), (92, 156), (77, 192), -9, 0.99)
    body((123, 61), (117, 118), (135, 34), 13, 0.97)
    arm((132, 62), (165, 88), (198, 65), 1, extended=True)
    sweep("M27 158L67 134 59 145ZM39 171L59 157 56 164")
    save("ladder-drill", transform(3, 6, 0, 0.97))


def draw_skater_jump():
    start()
    floorline(118, 221, 90)
    sweep("M13 192Q70 213 126 185L115 196Q61 223 13 192")
    sweep("M9 185Q39 193 74 191L66 195Q41 198 9 185", azure)
    leg((114, 130), (127, 163), (63, 151), -75, 1.09, True, 1, -1)
    arm((102, 74), (69, 56), (30, 72), 1.02, True, -1, True)
    leg((126, 131), (182, 148), (158, 206), -5, 1.18)
    torso((129, 73), (119, 132), 1.49)
    neck((154, 49), (130, 75), 1.21)
    head(155, 46, 23, 1.21)
    arm((151, 79), (133, 112), (88, 119), 1.14, flip=-1, extended=True)
    save("skater-jump", transform(3, 3, 0, 0.98))


# Free weights and medicine balls
def dumbbell(x, y, s=1, a=0):
    with group(transform(x, y, a, s)):
        rect("alloy", -20, -4, 40, 8, 2)
        for d in [-1, 1]:
            with group(f"scale({d} 1)"):
                path(ink, "M10-10L15-16H26L31-10V10L26 16H15L10 10Z")
                path(slate, "M10-10L15-16H26L31-10Z")
                path("rubber", "M17-9L22-15H26L31-9V9L26 15H22L17 9Z")
                path(mint, "M14-10L18-15H20L16-10V10L14 13Z")
                path(edge, "M22-4L25-7 28-4V4L25 7 22 4Z")


def draw_farmers_walk():
    start()
    floorline(119, 222, 88)
    sweep("M15 173L53 166 49 172ZM23 182L38 177 35 181Z")
    leg((99, 121), (94, 163), (53, 191), 36, 1, True)
    leg((122, 119), (149, 157), (161, 205), -12, 1.1)
    arm((139, 59), (157, 96), (175, 132), 1.03, True, grip=False)
    torso((113, 59), (110, 119), 1.29)
    neck((120, 31), (113, 56), 1.03)
    head(120, 31, 5, 1.05)
    dumbbell(175, 137, 1.19, -7)
    hand((175, 132), -21, 1.1, True)
    arm((88, 59), (72, 96), (58, 135), 1.08, flip=-1, grip=False)
    dumbbell(58, 140, 1.24, 7)
    hand((58, 135), 16, 1.16)
    save("farmers-walk", transform(7, 10, 0, 0.955))


def draw_weighted_lunge():
    start()
    floorline(120, 209, 105)
    leg((102, 141), (82, 196), (23, 178), 49, 1.12, True)
    leg((113, 143), (177, 141), (177, 193), 0, 1.15)
    arm((133, 81), (169, 117), (167, 79), 1.01, True, grip=False)
    dumbbell(169, 72, 0.94, 18)
    hand((167, 79), 167, 1.05, True)
    body((116, 76), (106, 142), (124, 39), 6, 1.07)
    arm((101, 81), (105, 116), (82, 80), 1.13, grip=False)
    dumbbell(77, 74, 1.04, -12)
    hand((82, 80), 152, 1.11)
    save("weighted-lunge", transform(9, 8, 0, 0.955))


def ball(x, y, r, a=0):
    with group(transform(x, y, a, r / 30), "medicine"):
        dot(ink, 0, 0, 30)
        dot("rubber", 0, 0, 27)
        path("ball", "M-19-19Q0-7 19-19C30-9 30 9 19 19Q0 8-19 19C-30 9-30-9-19-19Z")
        path("#FFE6B6", "M-19-17Q0-6 19-17Q0-3-19-17ZM-19 17Q0 7 19 17Q0 4-19 17Z")
        path("#FFE5A9", "M-24 4Q-24-8-19-12Q-22-5-24 4")
        path(slate, "M-13-21Q-5-27 7-24Q-4-24-13-20Z")
        for u in (-6, -2, 2, 6):
            line(edge, 1.45, f"M{u} -21l.8 4")
        mark(0, 0, 0.237, ink)


def draw_wall_ball():
    start()
    floorline(114, 222, 80)
    with group(transform(-6, 13, 0, 1, 0.92), layer="target"):
        rect(slate, 212, 36, 9, 178, 3)
        oval(ink, 216, 48, 15, 34)
        oval(sky, 212, 48, 14, 32)
        oval(ice, 212, 48, 10, 25)
        oval(blue, 212, 48, 8, 19)
        oval(mint, 212, 48, 4, 11)
        path(edge, "M197 212L212 188V212Z")
        rect(ink, 191, 211, 29, 7, 2)
    leg((77, 131), (105, 170), (100, 207), 9, 0.95, True)
    leg((66, 131), (66, 173), (47, 209), 7, 0.98)
    arm((85, 73), (119, 88), (143, 65), 0.89, True, extended=True)
    body((72, 76), (71, 132), (75, 44), -35, 0.91)
    arm((66, 75), (104, 66), (125, 44), 0.95, extended=True)
    sweep("M143 113L162 70 155 73 169 61 172 78 166 71ZM163 97L177 64 180 64")
    ball(165, 37, 25, -20)
    save("wall-ball")


def draw_medicine_ball_slam():
    start()
    floorline(120, 214, 98)
    leg((59, 120), (115, 147), (107, 199), 0, 1.1, True)
    leg((59, 118), (73, 163), (31, 200), 1, 1.1)
    arm((124, 111), (163, 123), (181, 138), 0.98, True, extended=True)
    body((122, 104), (59, 117), (151, 96), 48, 1.05)
    arm((117, 105), (126, 137), (148, 153), 1.1, extended=True)
    sweep("M172 35Q216 67 215 136L226 126 210 161 195 126 205 136Q207 78 172 35")
    sweep("M200 45Q230 74 227 117L221 110Q222 84 200 45", azure)
    ball(185, 186, 29, 28)
    path(blue, "M160 211L147 197 152 211ZM213 208L226 193 220 209ZM217 215L224 212 223 216Z")
    save("medicine-ball-slam", transform(-1, -10))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check SVGs without writing them")
    args = parser.parse_args()
    draw_sprint()
    draw_rower()
    draw_ski_erg()
    draw_bike()
    draw_assault_bike()
    draw_kettlebell_swing()
    draw_single_arm_kettlebell_sit_up()
    draw_kettlebell_plank_pull_through()
    draw_kettlebell_russian_twist()
    draw_box_jump()
    draw_burpee_broad_jump()
    draw_ladder_drill()
    draw_skater_jump()
    draw_farmers_walk()
    draw_weighted_lunge()
    draw_wall_ball()
    draw_medicine_ball_slam()

    for name, svg in artwork.items():
        path = OUTPUT / f"hiit-{name}.svg"
        if args.check:
            if not path.is_file() or path.read_bytes() != svg.encode("utf-8"):
                raise SystemExit(f"Artwork out of date: {path.name}")
        else:
            path.write_bytes(svg.encode("utf-8"))


if __name__ == "__main__":
    main()
