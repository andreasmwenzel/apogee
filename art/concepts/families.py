"""Apogee interface and product-line studies. Run with Blender 4.5 from the repo root."""

import base64
import json
import shutil
import subprocess
import sys
from itertools import pairwise
from math import atan2, pi, radians
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import parts as p
from parts import (
    angles,
    band,
    box,
    copper,
    finish,
    ink,
    rust,
    orange,
    radial,
    ring,
    rod,
    scene,
    silver,
    steel,
    turn,
    white,
)
from fleet import alloy, blue, carbon, foam, foil, nozzle, vane, window

folder = p.out / "families"
folder.mkdir(exist_ok=True)
scene.unit_settings.system = "METRIC"
scene.render.engine = "CYCLES"
scene.cycles.samples = 6
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"
scene.world = bpy.data.worlds.new("Softbox")
scene.world.color = (0.25, 0.31, 0.44)
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
diameters = [0.75, 1.5, 2, 3, 4.5, 6]
# Family, example tank and engine, tank barrel length, engine height, nozzle layout.
designs = [
    ("Lumen", "Wisp", "Wisp", 0.79, 0.47, 1),
    ("Breeze", "T-9", "Kite", 4.7, 1.12, 1),
    ("Stratus", "T-36", "Swift", 7.1, 1.64, 1),
    ("Zenith", "Meridian", "Meridian", 3.95, 2.1, 1),
    ("Thunder", "T-96", "Titan", 12.6, 3.2, 1),
    ("Thunder", "T-120", "Tempest", 16.5, 3.7, 5),
]
groups = []
records = []
black = finish("Bell interior", "101722")
sun = finish("Photovoltaic", "173c80", 0.38, 0.18)
gold = finish("Kapton", "f7bb54", 0.53, 0.38)
turquoise = finish("Pressure ID", "30bdd5", 0.32)


def collection(name):
    p.group = bpy.data.collections.new(name)
    scene.collection.children.link(p.group)
    groups.append(p.group)
    return p.group


def marker(name, z, diameter, sign=1, x=0):
    obj = bpy.data.objects.new(name, None)
    p.group.objects.link(obj)
    obj.parent = p.root
    obj.location = (x, 0, z)
    obj.rotation_euler.x = pi if sign < 0 else 0
    obj["interface"] = (
        "recovery" if "parachute" in name.lower() else "radial" if name == "Side shoe" else "axial"
    )
    obj.empty_display_type = "CIRCLE"
    obj.empty_display_size = diameter / 2
    obj["diameter_m"] = float(diameter)
    return obj


def start(name, z=0, x=0):
    p.x = x
    p.part(name, z)
    p.root.rotation_euler.z = radians(-10)
    return p.root


def collar(d, z, sign):
    r = d / 2
    h = min(0.06, d * 0.023)
    band(steel, z + sign * h / 2, r, h, b=h / 9)
    ring(alloy, z + sign * h * 0.2, r * 0.78, r * 1.005, h * 0.28)
    for a in angles(8):
        box(silver, a, r, z + sign * h * 0.65, h * 1.35, h * 0.42, h * 0.67, h * 0.055)


def drive(i, d, h, count):
    r = d / 2
    band(ink, 0.865 * h, 0.88 * r, 0.22 * h)
    turn("Thrust frame", steel, [(0.82 * h, 0.89 * r), (0.91 * h, r), (h, r)])
    collar(d, h, -1)
    band(orange, 0.915 * h, r * 1.004, 0.035 * h, b=0.003)
    for a in angles(24):
        box(silver, a, 0.89 * r, h * 0.821, 0.071 * r, 0.045 * r, 0.115 * h)
    spread = 0.61 * r if count > 1 else 0
    lip = [0.72, 0.64, 0.72, 0.81, 0.8, 0.34][i] * r
    for a in ([] if "--game" in sys.argv else angles(count)):
        pos = radial(a, spread, 0)
        # Size the cooling hoops to the local flare so they sit on the bell.
        throat = [0.21, 0.32, 0.285, 0.19, 0.37, 0.32][i]
        curve = [0.22, 0.07, 0.71, 0.54, 0.89, 0.45][i]
        bands = [[3, 8], [6], [2, 5, 8], [1, 9], [2, 3, 4, 7, 8], [3, 7]][i]

        def profile(t):
            return lip * (1 - (1 - throat) * t * (1 - curve + curve * t))

        path = [(0.62 * h * j / 20, profile(j / 20)) for j in range(21)]
        shell = [silver, copper, steel, carbon, carbon, steel][i]
        turn(
            "Expansion bell", shell, [(z, radius - 0.039 * lip) for z, radius in reversed(path)] + path
        ).location = pos
        turn(
            "Ablative liner",
            black,
            [(z, radius - 0.052 * lip) for z, radius in reversed(path)]
            + [(z, radius - 0.036 * lip) for z, radius in path],
        ).location = pos
        ring(alloy, 0.014 * h, 0.944 * lip, 1.014 * lip, 0.028 * h).location = pos
        for k in bands:
            rr = profile(k / 10)
            ring(
                copper if k == bands[-1] else silver, h * 0.062 * k, rr * 0.963, rr + lip * 0.045, h * 0.019
            ).location = pos
        band(ink, 0.68 * h, lip * (throat + 0.02), 0.166 * h).location = pos
        band(copper, 0.68 * h, lip * (throat + 0.063), 0.067 * h).location = pos
        ring(steel, 0.739 * h, 0.16 * lip, 0.62 * lip, 0.049 * h).location = pos
        for j in angles([4, 4, 8, 6, 12, 6][i]):
            first = pos + radial(j, profile(0.79), 0.49 * h)
            elbow = pos + radial(j, 0.65 * lip, 0.64 * h)
            rod(silver, first, elbow, 0.031 * lip)
            rod(alloy, elbow, pos + radial(j, 0.74 * lip, 0.8 * h), 0.044 * lip)
            band(orange, 0.642 * h, 0.062 * lip, 0.049 * h, 12, 0.003).location = pos + radial(
                j, 0.65 * lip, 0
            )
    if i == 1:
        host = p.root
        for a in angles(4):
            child("Swept fin", host)
            vane(
                orange,
                a,
                [(0.67 * r, 0.8 * h), (1.58 * r, 0.16 * h), (1.58 * r, 0.04 * h), (0.78 * r, 0.38 * h)],
                0.056,
            )
        p.root = host


def child(name, host):
    obj = start(name)
    obj.parent = host
    obj.location = (0, 0, 0)
    obj.rotation_euler.z = 0


def solar(d, z, span):
    r = d / 2
    host = p.root
    for side in [-1, 1]:
        child("Solar array", host)
        a = side * pi / 2
        rod(silver, radial(a, r * 0.88, z), radial(a, r + span, z), 0.041 * r)
        for k in range(3):
            dist = r + span * (0.24 + 0.30 * k)
            w = span * 0.288
            box(alloy, a, dist, z, 0.081 * r, w, 0.98 * r)
            for j in range(4):
                for l in range(2):
                    box(
                        sun if (j + l) % 2 else blue,
                        a,
                        dist + (l - 0.5) * w * 0.48,
                        z + (j - 1.5) * 0.236 * r,
                        0.088 * r,
                        w * 0.46,
                        0.224 * r,
                        0.002,
                    )
            box(foil, a, dist, z + 0.488 * r, 0.096 * r, 0.09 * w, 0.047 * r, 0.002)

    p.root = host


def barrel(i, d, h):
    r = d / 2
    collar(d, 0, 1)
    collar(d, h, -1)
    band(ink, h / 2, r * (0.88 if i == 0 else 0.96), h * 0.998)
    if i == 0:
        for j, a in enumerate(angles(8)):
            box(foil if j % 2 else gold, a, 0.9 * r, h / 2, 0.72 * r, 0.1 * r, h * 0.83, 0.018)
            box(steel, a, 0.96 * r, h / 2, 0.04 * r, 0.04 * r, 0.82 * h, 0.003)
        for t in [0.18, 0.8]:
            ring(carbon, h * t, 0.9 * r, 1.015 * r, 0.03, 8)
        for a in angles(4):
            rod(alloy, radial(a, 0.92 * r, 0.03), radial(a + pi / 4, 0.92 * r, h - 0.03), 0.008)
    elif i == 3:
        for j, a in enumerate(angles(12)):
            box(white if j % 3 else alloy, a, 0.947 * r, h / 2, 0.478 * r, 0.054 * r, 0.88 * h, 0.026)
            for k in range(6):
                box(steel, a, 0.98 * r, 0.16 * h + k * 0.078, 0.30 * r, 0.022 * r, 0.032, 0.004)
            box(turquoise if j % 3 == 0 else silver, a, 0.982 * r, 0.77 * h, 0.16 * r, 0.024 * r, 0.14 * h)
        band(steel, h * 0.48, r, 0.09)
        band(orange, h * 0.48, 1.005 * r, 0.036)
        for a in [pi * 0.25, pi * 0.75, pi * 1.25, pi * 1.75]:
            box(ink, a, r, 0.89 * h, 0.33, 0.31, 0.39)
            for k in [-1, 1]:
                box(silver, a + k * 0.061, r + 0.14, 0.89 * h, 0.115, 0.075, 0.29)
    else:
        heavy = i >= 4
        band(foam if heavy else white, h / 2, r, h * 0.84)
        for z in [0.06 * h, 0.94 * h]:
            band(white if heavy else ink, z, r, 0.092 * h)
            for a in angles(48 if heavy else 36):
                box(white if heavy else steel, a, r, z, 0.037 * r, 0.033 * r, h * 0.084, 0.004)
        for t in [0.16, 0.84] if i == 1 else [0.092, 0.908]:
            band(ink, h * t, r * 1.012, 0.049 * d)
            band(orange, h * t, r * 1.019, 0.023 * d)
        for k in range(1, 10 if heavy else 4):
            ring(
                rust if heavy else silver,
                h * (0.09 + 0.82 * k / (10 if heavy else 4)),
                0.99 * r,
                1.003 * r,
                0.006 * d,
            )
        for a in [-1.12, 1.12]:
            rod(alloy, radial(a, r * 1.032, 0.073 * h), radial(a, r * 1.032, 0.927 * h), r * 0.034)
            for k in range(6):
                box(silver, a, r * 1.035, h * (0.1 + k * 0.16), 0.134 * r, 0.091 * r, 0.04 * r, 0.005)
        if heavy:
            for a in angles(4):
                box(white, a, r, 0.79 * h, 0.31 * r, 0.031 * r, 0.6 * r)
                for k in range(i - 2):
                    box(ink, a, 1.022 * r, 0.70 * h + 0.055 * d * k, 0.23 * r, 0.018 * r, 0.023 * d)
        else:
            # Raised pennant and directional registration marks.
            for a in [0, pi]:
                for k in [-1, 1]:
                    ob = box(orange, a, r * 1.008, 0.605 * h, 0.105 * r, 0.039 * r, 0.55 * r)
                    ob.location.x += k * 0.11 * r
                    ob.rotation_euler.y = -k * 0.42
                if i == 2:
                    for j, char in enumerate("APOGEE"):
                        data = bpy.data.curves.new("Marking", "FONT")
                        data.body = char
                        data.align_x = "CENTER"
                        data.align_y = "CENTER"
                        data.size = 0.306
                        data.extrude = 0.006
                        data.materials.append(ink)
                        glyph = bpy.data.objects.new(char, data)
                        p.group.objects.link(glyph)
                        glyph.parent = p.root
                        glyph.location = radial(a, r + 0.008, 0.53 * h - 0.316 * j)
                        glyph.rotation_euler = (pi / 2, 0, a)
                    continue
                for j in range(3):
                    box(
                        ink,
                        a,
                        1.006 * r,
                        h * 0.40 - 0.104 * r * j,
                        (0.44 - 0.085 * j) * r,
                        0.024 * r,
                        0.051 * r,
                        0.004,
                    )
    for t in [0.04, 0.96]:
        ring(silver, h * t, r * 0.968, 1.009 * r, 0.014 * d)


def joint(d, h):
    r = d / 2
    ring(ink, h / 2, 0.76 * r, 0.98 * r, h)
    for t in [0.105, 0.895]:
        ring(alloy, h * t, 0.755 * r, r, h * 0.21)
    for a in angles(12):
        box(orange, a, r, 0.5 * h, 0.21 * r, 0.083 * r, 0.64 * h, 0.012)
        box(steel, a, 1.044 * r, 0.5 * h, 0.099 * r, 0.047 * r, 0.42 * h, 0.005)


def adapter(lower, upper, h):
    a, b = lower / 2, upper / 2
    turn("Transition", white, [(0, a), (0.12 * h, a), (0.88 * h, b), (h, b)])
    collar(lower, 0, 1)
    collar(upper, h, -1)
    band(ink, h * 0.12, a * 1.002, h * 0.066, b=0.003)
    band(orange, h * 0.9, b * 1.014, h * 0.086, b=0.004)
    for j in angles(16):
        rod(silver, radial(j, a, 0.12 * h), radial(j, b, 0.88 * h), 0.009 * lower)


def cabin_profile(d, h):
    r = d / 2
    return [(0.144 * h, r), (0.46 * h, 0.959 * r), (0.83 * h, 0.59 * r), (0.92 * h, 0.38), (h, 0.375)]


def cabin_section(d, h, x):
    # Cut away the front half. Use the same outer meridian as the assembled capsule.
    start("Cabin section", 0, x)
    p.root.rotation_euler.z = 0
    profile = cabin_profile(d, h)
    inner = [(z, r - 0.12) for z, r in profile]
    path = profile + list(reversed(inner)) + [profile[0]]
    verts = [radial(pi / 2 + pi * k / 48, r, z) for z, r in path for k in range(49)]
    faces = [
        (j + i, j + i + 1, j + i + 50, j + i + 49) for j in range(0, len(verts) - 49, 49) for i in range(48)
    ]
    p.mesh("Pressure vessel section", verts, faces, steel)
    for a in [-pi / 2, pi / 2]:
        for (z0, r0), (z1, r1) in pairwise(profile):
            rod(white, radial(a, r0 - 0.06, z0), radial(a, r1 - 0.06, z1), 0.061)
    band(carbon, 0.066 * h, d / 2, 0.132 * h)
    band(orange, 0.136 * h, d / 2, 0.016 * h)
    band(steel, h, 0.375, 0.045)
    band(white, 0.144 * h, d / 2 - 0.12, 0.046)
    for a in [pi * 0.565, pi * 0.75, pi, pi * 1.25, pi * 1.435]:
        for (z0, r0), (z1, r1) in pairwise(inner):
            rod(alloy, radial(a, r0, z0), radial(a, r1, z1), 0.023)
    for a in [pi * 0.6, pi * 1.4]:
        box(ink, a, d * 0.435 - 0.115, 0.321 * h, 0.184, 0.095, 0.37, 0.023)
        for j in range(4):
            box(
                turquoise if j == 0 else silver,
                a,
                d * 0.435 - 0.165,
                0.291 * h + j * 0.058,
                0.10,
                0.024,
                0.026,
                0.005,
            )
    positions = [0] if d == 2 else [-0.51, 0.51]
    floor = h * 0.144 + 0.065
    zbase = floor - min(v[2] for v in seated["vertices"])

    def clearance(x, y, z):
        for (z0, r0), (z1, r1) in pairwise(inner):
            if z0 <= z <= z1:
                return r0 + (r1 - r0) * (z - z0) / (z1 - z0) - (x * x + y * y) ** 0.5
        raise ValueError("Pilot outside cabin")

    for offset in positions:
        gap = min(clearance(u + offset, v, w + zbase) for u, v, w in seated["vertices"])
        assert gap > 0.06, (d, gap)
        print(f"Cabin {d} m · minimum radial clearance {gap:.3f} m", flush=True)
        for mat, y, z, w, depth, height in [
            (silver, 0.08, 0.157, 0.39, 0.36, 0.32),
            (ink, 0.014, 0.295, 0.68, 0.59, 0.11),
            (carbon, 0.488, 0.72, 0.686, 0.111, 0.95),
            (orange, 0.489, 1.18, 0.66, 0.154, 0.094),
        ]:
            box(mat, 0, -y, floor + z, w, depth, height, 0.041).location.x = offset
        for side in [-1, 1]:
            box(steel, 0, 0.005, floor + 0.364, 0.067, 0.55, 0.21).location.x = offset + side * 0.348
    for offset in positions:
        obj = pilot(x + offset, seated)
        obj.rotation_euler.z = 0
        obj.location.z = zbase
        obj["standing_scale"] = 1.0


def capsule(d, h):
    r = d / 2
    collar(d, 0, 1)
    band(carbon, 0.065 * h, r, 0.104 * h)
    band(orange, 0.128 * h, r * 1.008, 0.037 * h)
    turn("Cabin", white if d == 2 else ink, cabin_profile(d, h))
    for a in angles(24):
        rod(silver, radial(a, 0.994 * r, 0.17 * h), radial(a, 0.958 * r, 0.45 * h), 0.009 * d)
    slope = -atan2(0.369 * r, 0.37 * h)
    for a in [-0.47, 0.47, pi - 0.47, pi + 0.47]:
        window(a, 0.802 * r, 0.617 * h, 0.405 * r, 0.205 * h, steel if d == 2 else alloy, slope)
    for a in [-pi / 2, pi / 2]:
        box(steel, a, 0.976 * r, 0.34 * h, 0.53 * r, 0.078 * r, 0.29 * h, 0.05)
        box(white, a, 1.021 * r, 0.34 * h, 0.44 * r, 0.038 * r, 0.243 * h, 0.044)
        box(orange, a, 1.05 * r, 0.35 * h, 0.26 * r, 0.023 * r, 0.061 * h)
    for a in angles(8):
        box(ink, a, 0.391, 0.93 * h, 0.139, 0.059, 0.091)
    collar(0.75, h, -1)


def pack(h):
    turn("Recovery lid", orange, [(0, 0.375), (0.43 * h, 0.375), (0.85 * h, 0.207), (h, 0.092)])
    band(white, h * 0.268, 0.381, h * 0.205, b=0.006)
    for a in angles(6):
        box(steel, a, 0.379, h * 0.343, 0.073, 0.031, 0.158, 0.008)


def shroud(d, h):
    r = d / 2
    profile = [
        (0, r),
        (0.16 * h, r),
        (0.41 * h, r * 1.092),
        (0.65 * h, r * 1.092),
        (0.83 * h, 0.80 * r),
        (0.99 * h, 0.152 * r),
        (h, 0.09 * r),
    ]
    turn("Split fairing", white, profile)
    collar(d, 0, 1)
    band(ink, h * 0.109, r * 1.005, h * 0.073)
    band(orange, 0.158 * h, r * 1.008, 0.021 * h)
    for a in [-0.82, pi - 0.82]:
        for (z1, r1), (z2, r2) in pairwise(profile):
            rod(silver, radial(a, r1, z1), radial(a, r2, z2), 0.009 * d)
    for a in angles(8):
        box(ink, a, 1.093 * r, 0.49 * h, 0.109 * r, 0.028 * r, 0.025 * h)
    turn("Tip", orange, [(0.942 * h, 0.35 * r), (0.99 * h, 0.155 * r), (h, 0.093 * r)])


def bus(d, h):
    r = d / 2
    band(steel, h * 0.38, r, 0.76 * h, 8)
    for a in angles(8):
        box(white, a, 0.934 * r, 0.42 * h, 0.632 * r, 0.08 * r, 0.52 * h, 0.01)
        box(ink, a, 0.984 * r, 0.43 * h, 0.31 * r, 0.041 * r, 0.22 * h, 0.004)
    band(ink, 0.8 * h, 0.90 * r, 0.14 * h)
    band(foil, 0.893 * h, 0.58 * r, 0.109 * h)
    band(silver, 0.97 * h, 0.42 * r, 0.06 * h)
    solar(d, h * 0.46, d * 1.37)


def booster(d, h):
    if "--game" not in sys.argv:
        nozzle(0, 0, d * 0.375, d * 0.768, carbon)
    turn(
        "Solid case",
        white,
        [
            (d * 0.69, d * 0.43),
            (d * 0.84, d * 0.5),
            (0.78 * h, d * 0.5),
            (0.91 * h, d * 0.392),
            (h, d * 0.064),
        ],
    )
    for t in [0.16, 0.43, 0.70, 0.778]:
        band(ink, t * h, d * 0.506, 0.061 * d)
    for t in [0.168, 0.708]:
        band(orange, t * h, d * 0.509, 0.061 * d)
    for t in [0.31, 0.63]:
        box(steel, pi / 2, d * 0.595, t * h, 0.27 * d, 0.20 * d, 0.38 * d)
    for a in angles(8):
        rod(silver, radial(a, d * 0.497, 0.19 * h), radial(a, d * 0.497, 0.70 * h), d * 0.012)


def pilot(x, body=None):
    body = body or suit
    start("Terran · EVA", 0, x)
    obj = p.mesh("Suit", body["vertices"], body["triangles"], white)
    mats = {}
    for face, code in zip(obj.data.polygons, body["colors"]):
        if code not in mats:
            mats[code] = len(obj.data.materials)
            obj.data.materials.append(finish("EVA " + code, code, 0.62 if code == "c88129" else 0.14))
        face.material_index = mats[code]
        face.use_smooth = True
    return p.root


suit = json.loads(subprocess.check_output(["node", "art/concepts/pilot-reference.ts"]))
seated = json.loads(subprocess.check_output(["node", "art/concepts/pilot-reference.ts", "--seated"]))
roots = []
centers = [-15, -11, -6, 1, 8.6, 19]


def stack(i):
    name, tank, motor, length, engine_h, bells = designs[i]
    d = diameters[i]
    col = collection(f"{i + 1:02} {name} · {d} m")
    x = centers[i]
    z = 0
    width = d
    sequence = []

    def piece(title, h, top=None):
        nonlocal z, width
        obj = start(name + " / " + title, z, x)
        if sequence:
            marker("Parachute base" if title == "Main parachute" else "Base", 0, width, -1)
        if top:
            marker("Main parachute mount" if title == "Return capsule" else "Top", h, top)
        obj["height_m"] = float(h)
        obj["lower_m"] = width if sequence else 0
        obj["upper_m"] = top or 0
        roots.append((obj, len(sequence), i, 0))
        sequence.append(dict(part=title, base=z, height=h, bottom=width if len(sequence) else None, top=top))
        width = top
        z += h
        return obj

    piece(motor + " engine", engine_h, d)
    drive(i, d, engine_h, bells)
    tank_root = piece(tank + " tank", length, d)
    barrel(i, d, length)
    if i == 3 and "--game" not in sys.argv:
        solar(d, length * 0.58, d * 0.71)
    if i in (1, 4, 5):
        top = diameters[i - 1]
        rise = (d - top) * 0.92
        piece(f"{d} to {top} adapter", rise, top)
        adapter(d, top, rise)
    h = 0.14 * width
    piece("Separator", h, width)
    joint(width, h)
    if i == 0:
        piece("Guidance bus", 0.48)
        bus(d, 0.48)
    elif i in (2, 3):
        h = 2.72 if i == 2 else 3.06
        piece("Return capsule", h, 0.75)
        capsule(d, h)
        piece("Main parachute", 0.59)
        pack(0.59)
    elif i == 1:
        piece("Telemetry", 0.66, 0.75)
        band(ink, 0.33, 0.372, 0.66)
        for a in angles(8):
            box(white, a, 0.358, 0.33, 0.24, 0.056, 0.51)
            box(blue, a, 0.39, 0.31, 0.14, 0.025, 0.28)
        piece("Nose cone", 1.32)
        shroud(0.75, 1.32)
    else:
        h = width * 1.94
        piece("Payload fairing", h)
        shroud(diameters[i - 1], h)
    if i == 5:
        for sign in (-1, 1):
            # The core rotates for the artwork, but shoe positions stay on the lateral axis.
            p.root = tank_root
            for t in [0.31, 0.63]:
                peg = marker("Side shoe", t * 14.5 + 0.14 - engine_h, 0.54)
                peg.location = radial(sign * pi / 2 - p.root.rotation_euler.z, 3, peg.location.z)
                peg.rotation_euler = (
                    (Vector((peg.location.x, peg.location.y, 0))).to_track_quat("Z", "Y").to_euler()
                )
        for sign in (-1, 1):
            obj = start("Thunder / Strap-on", 0.14, x + sign * 4.39)
            obj.rotation_euler.z = pi if sign > 0 else 0
            booster(2, 14.5)
            roots.append((obj, 0, i, sign))
            for t in [0.31, 0.63]:
                marker("Side shoe", t * 14.5, 0.54, 1, 1.39).rotation_euler.y = pi / 2
    records.append(dict(family=name, diameter=d, center=x, height=z, parts=sequence))
    return col


vehicles = [stack(i) for i in range(6)]
if "--game" in sys.argv:
    from game_asset import compress, game_asset

    # Bells remain dynamic for liner heating and exhaust. Solar panels on
    # service tanks are separate player-installed equipment.
    assets = {}
    collection("Flight adapters")
    reducers = []
    for j, (lo, hi) in enumerate(pairwise(diameters)):
        reducers.append(start(f"Reducer {j}"))
        adapter(hi, lo, (hi - lo) * 0.92)

    for obj in scene.objects:
        obj.modifiers.clear()
        if obj.type == "FONT":
            obj.data.resolution_u = 3
    bpy.context.view_layer.update()
    for j, root in enumerate(reducers):
        data = game_asset(root, root.children_recursive)
        assets[f"Reducer{j}"] = base64.b64encode(compress(data)).decode()
    for root, n, i, side in roots:
        if side:
            if side == 1:
                data = game_asset(root, root.children_recursive)
                assets["Strap"] = base64.b64encode(compress(data)).decode()
            continue
        title = records[i]["parts"][n]["part"]
        name = ("Frame" if n == 0 else "Barrel" if n == 1 else {
            "Guidance bus": "Bus", "Return capsule": "Cabin", "Main parachute": "Pack" if i == 2 else None,
            "Telemetry": "Telemetry", "Nose cone": "Nose", "Payload fairing": "Fairing"
        }.get(title))
        if name:
            assets[name + str(i)] = base64.b64encode(compress(game_asset(root, root.children_recursive))).decode()
    Path("src/render/stacks.json").write_text(json.dumps(assets, indent=2) + "\n")
    sys.exit(0)

reference = collection("Scale · Terran")
pilot(-17.55)
transitions = collection("Transitions")
for j, (lo, hi) in enumerate(pairwise(diameters)):
    obj = start(f"Reducer {hi} to {lo}", 0, [-8.5, -5.9, -2.4, 2, 8][j])
    h = (hi - lo) * 0.92
    marker("Base", 0, hi, -1)
    marker("Top", h, lo)
    adapter(hi, lo, h)
    obj.location.y = 35

section = collection("Seating · Stratus and Zenith")
cabin_section(2, 2.72, -1.28)
cabin_section(3, 3.06, 1.64)
pilot(-3.33)
for ob in section.objects:
    if ob.parent is None:
        ob.location.y = -24

camera = bpy.data.cameras.new("Elevation")
scene.camera = bpy.data.objects.new("Elevation", camera)
scene.collection.objects.link(scene.camera)
camera.type = "ORTHO"
camera.clip_end = 500
lamps = []
for loc, energy, size, tint in [
    ((-5, -6, 8), 1330, 5, (1, 0.91, 0.81)),
    ((5, -4, 4), 660, 4, (0.68, 0.83, 1)),
    ((-1, -5, 0), 240, 4, (0.73, 0.86, 1)),
    ((2, 4, 7), 1750, 4, (0.76, 0.9, 1)),
]:
    lamp = bpy.data.lights.new("Softbox", "AREA")
    lamp.color = tint
    obj = bpy.data.objects.new("Softbox", lamp)
    scene.collection.objects.link(obj)
    lamps.append((obj, Vector(loc), energy, size))


def frame(show, target, w, h, pixels, tilt=0.075):
    target = Vector(target)
    for c in groups:
        c.hide_render = c not in show
    s = max(w, h) / 11
    for obj, loc, energy, size in lamps:
        obj.location = target + (loc - Vector((0, 0, 4))) * s
        obj.data.energy = energy * s * s
        obj.data.size = size * s
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera.location = target + Vector((0, -60, 60 * tilt))
    scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.ortho_scale = max(w, h)
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = round(pixels * w / max(w, h))
    scene.render.resolution_y = round(pixels * h / max(w, h))


def render(name):
    scene.render.filepath = str(folder / (name + ".png"))
    bpy.ops.render.render(write_still=True)


def separate(opened):
    for obj, n, i, side in roots:
        if side:
            obj.location.x = centers[i] + side * (4.39 + opened * 1.35)
        else:
            obj.location.z = records[i]["parts"][n]["base"] + opened * diameters[i] * 0.33 * n


def check_nodes():
    """Every port on an assembled study must have exactly one opposing mate."""
    bpy.context.view_layer.update()
    for col in vehicles:
        ports = [m for m in col.objects if "interface" in m]
        for port in ports:
            mates = [
                other
                for other in ports
                if other != port
                and (other.matrix_world.translation - port.matrix_world.translation).length < 0.0001
            ]
            assert len(mates) == 1, (col.name, port.name)
            mate = mates[0]
            assert mate["interface"] == port["interface"] and mate["diameter_m"] == port["diameter_m"]
            assert mate.matrix_world.col[2].xyz.dot(port.matrix_world.col[2].xyz) < -0.9999
        print(col.name, len(ports) // 2, "matched joints", flush=True)


def lineup():
    frame(vehicles + [reference], (3.4, 0, 15.36), 45, 32.6, 2550, 0.025)


check_nodes()
(folder / "interfaces.json").write_text(json.dumps(records, indent=2))
lineup()
bpy.ops.wm.save_as_mainfile(filepath=str(folder / "Families.blend"), compress=True)
render("Lineup")
frame([section], (-0.28, -24, 1.5), 7.48, 3.61, 1696, 0.095)
render("Seats")
for opened in (0, 1):
    separate(opened)
    if opened:
        frame(vehicles + [reference], (3.4, 0, 19.1), 45, 40.4, 2400, 0.075)
        bpy.ops.wm.save_as_mainfile(filepath=str(folder / "Exploded.blend"), compress=True)
    for i, rec in enumerate(records):
        d = rec["diameter"]
        h = rec["height"] + opened * (len(rec["parts"]) - 1) * d * 0.33
        span = [3.15, 2.85, 2.67, 7.93, 5.6, 11.9 + 2.7 * opened][i]
        frame([vehicles[i]], (centers[i], 0, h / 2), span, h + d * 0.48, 1280, 0.14 if opened else 0.055)
        render(str(i) + ("-parts" if opened else "-stack"))
for i, rec in enumerate(records):
    engine = next(obj for obj, n, idx, side in roots if idx == i and not n and not side)
    hidden = [m for m in vehicles[i].objects if not m.parent and m != engine]
    for obj in hidden:
        for m in obj.children_recursive:
            m.hide_render = True
    d = rec["diameter"]
    span = d * (1.76 if i == 1 else 1.36)
    frame([vehicles[i]], (centers[i], 0, rec["parts"][0]["height"] * 0.48), span, span, 900, -0.82)
    render(f"{i}-engine")
    for obj in hidden:
        for m in obj.children_recursive:
            m.hide_render = False
frame([transitions], (1, 35, 0.67), 21.6, 3.7, 2200, 0.30)
render("Reducers")


def review():
    """A self-contained comparison sheet. FFmpeg is optional for smaller inline previews."""
    template = Path(__file__).with_suffix(".html").read_text()
    images = {}
    for name in [
        "Lineup",
        "Seats",
        "Reducers",
        *[f"{i}-{view}" for i in range(6) for view in ("stack", "parts", "engine")],
    ]:
        file = folder / (name + ".png")
        if shutil.which("ffmpeg"):
            webp = file.with_suffix(".webp")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(file),
                    "-c:v",
                    "libwebp",
                    "-quality",
                    "92",
                    str(webp),
                ],
                check=True,
            )
            content = webp.read_bytes()
            kind = "webp"
        else:
            content = file.read_bytes()
            kind = "png"
        images[name] = "data:image/" + kind + ";base64," + base64.b64encode(content).decode()
    document = template.replace("CATALOGUE_JSON", json.dumps(records)).replace(
        "RENDERS_JSON", json.dumps(images)
    )
    (folder / "Review.html").write_text(document)


review()
