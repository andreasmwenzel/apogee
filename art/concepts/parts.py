"""Three exploded part studies. Run with Blender 4.5 from the repository root."""

import json
import subprocess
import sys
from itertools import pairwise
from math import cos, radians, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

widths = "--widths" in sys.argv
assembled = "--assembled" in sys.argv
height = 4.4 if assembled else 2.4
base = 1.775 if assembled else 2.46
out = Path(".scratch/parts").resolve()
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def finish(name, color, metal=0, rough=0.32):
    m = bpy.data.materials.new(name)
    rgb = [int(color[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    m.diffuse_color = [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in rgb] + [1]
    m.metallic, m.roughness = metal, rough
    m.use_nodes = True
    shader = m.node_tree.nodes["Principled BSDF"]
    for key, value in [("Base Color", m.diffuse_color), ("Metallic", metal), ("Roughness", rough)]:
        shader.inputs[key].default_value = value
    return m


white = finish("Ivory", "f3f4ef", 0.18)
ink = finish("Graphite", "172238", 0.42)
steel = finish("Steel", "576780", 0.75)
silver = finish("Titanium", "7d8fa1", 0.66)
copper = finish("Copper", "ec984f", 0.78)
glass = finish("Cockpit", "104162", 0.52, 0.13)
palette = json.loads(
    subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {systemModels} from './src/render/palette.ts'; console.log(JSON.stringify(systemModels(null).paint))",
        ]
    )
)
orange = finish("paint.primary", palette["primary"][1:], 0.18)
rust = finish("paint.dark", palette["dark"][1:], 0.36)
light = finish("paint.illuminated", palette["illuminated"][1:])
lamp = light.node_tree.nodes["Principled BSDF"].inputs
lamp["Emission Color"].default_value = light.diffuse_color
lamp["Emission Strength"].default_value = 3


def part(name, z):
    global root
    root = bpy.data.objects.new(name, None)
    group.objects.link(root)
    root.location = (x, 0, z)
    root.rotation_euler.z = radians(-15)


def mesh(name, verts, faces, mat, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    obj.parent = root
    data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Edge radius", "BEVEL")
        mod.width, mod.segments = bevel, 3
        mod.harden_normals = True
    return obj


def radial(a, r, z):
    return Vector((sin(a) * r, -cos(a) * r, z))


def angles(n):
    return [tau * i / n for i in range(n)]


# Profiles run from bottom to top, with optional returns for hollow bells.
def turn(name, mat, profile, n=64, bevel=0):
    verts = [radial(a - tau / (2 * n), r, z) for z, r in profile for a in angles(n)]
    faces = [
        (j + i, j + (i + 1) % n, j + n + (i + 1) % n, j + n + i)
        for j in range(0, len(verts) - n, n)
        for i in range(n)
    ]
    if profile[0] == profile[-1]:
        verts = verts[:-n]
        faces = [tuple(v % len(verts) for v in face) for face in faces]
    else:
        faces.extend([tuple(reversed(range(n))), tuple(range(len(verts) - n, len(verts)))])
    obj = mesh(name, verts, faces, mat, bevel)
    if "--game" in sys.argv and n >= 24:
        # Preserve revolved components as profiles instead of storing every longitude.
        obj["segments"] = n
        if profile[0] != profile[-1]:
            profile = [(profile[0][0], 0), *profile, (profile[-1][0], 0)]
        obj["profile"] = [[float(z), float(r)] for z, r in profile]
    if n >= 32 and not bevel:
        for p in obj.data.polygons:
            p.use_smooth = abs(p.normal.z) < 0.999
        for edge in obj.data.edges:
            a, b = edge.vertices
            if a // n == b // n:
                edge.use_edge_sharp = True
    return obj


def band(mat, z, r, h, n=64, b=0.012):
    return turn("Collar", mat, [(z - h / 2, r), (z + h / 2, r)], n, b)


def box(mat, a, r, z, w, d, h, b=0.012):
    verts = [
        (i * w / 2, j * d / 2, k * h / 2) for k in (-1, 1) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ]
    obj = mesh(
        "Fitting",
        verts,
        [(3, 2, 1, 0), (4, 5, 6, 7)] + [(i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i) for i in range(4)],
        mat,
        b,
    )
    obj.location = radial(a, r, z)
    obj.rotation_euler.z = a
    return obj


def rod(mat, start, end, r):
    delta = end - start
    obj = band(mat, 0, r, delta.length, 16, 0.004)
    obj.location = (start + end) / 2
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    return obj


def ring(mat, z, inner, outer, h, n=64):
    lo, hi = z - h / 2, z + h / 2
    return turn("Rim", mat, [(lo, outer), (hi, outer), (hi, inner), (lo, inner), (lo, outer)], n, 0.003)


def flange(z, side):
    ring(silver, z + side * 0.003, 0.606, 0.795, 0.012)
    ring(steel, z + side * 0.003, 0.289, 0.49, 0.012)
    band(ink, z + side * 0.006, 0.226, 0.016)
    for a in angles(8):
        band(ink, z + side * 0.01, 0.044, 0.012, 6, 0.002).location = radial(a, 0.703, 0)


def pod(i):
    part("Crew pod", base + height + (0.017 if assembled else 0.46))
    band(ink, 0.07, 1, 0.14)
    flange(0, -1)
    band(silver, 0.15, 0.97, 0.055)
    if i == 0:
        turn(
            "Shell",
            white,
            [(0.16, 0.97), (0.26, 0.99), (0.58, 0.96), (0.91, 0.86), (1.15, 0.73), (1.32, 0.57), (1.4, 0.38)],
        )
        band(orange, 0.29, 0.997, 0.16)
        for a in angles(5):
            axis = radial(a, 1, 0.31).normalized()
            center = radial(a, 0.88, 0.83)
            for mat, r, t in [
                (ink, 0.297, 0.06),
                (white, 0.267, 0.09),
                (steel, 0.228, 0.11),
                (glass, 0.193, 0.12),
            ]:
                rod(mat, center - axis * 0.09, center + axis * t, r)
            for j in (-1, 0, 1):
                box(ink, a + 0.62, 0.957, 0.55 + j * 0.055, 0.19, 0.034, 0.03)
        band(orange, 1.39, 0.448, 0.095)
    elif i == 1:
        turn("Pressure cabin", silver, [(0.16, 0.91), (0.7, 0.87), (1.24, 0.54), (1.4, 0.37)], 12)
        band(ink, 0.42, 0.934, 0.46, 12)
        for a in angles(6):
            for mat, r, w, h in [
                (ink, 0.755, 0.73, 0.69),
                (orange, 0.79, 0.68, 0.63),
                (glass, 0.83, 0.56, 0.49),
            ]:
                box(mat, a, r, 0.929, w, 0.115, h, 0.056).rotation_euler.x = -0.49
            rod(white, radial(a + 0.524, 1, 0.21), radial(a + 0.524, 0.48, 1.39), 0.07)
            box(white, a, 0.92, 0.398, 0.65, 0.1, 0.295, 0.035)
            box(steel, a, 0.98, 0.398, 0.32, 0.03, 0.15)
            box(light, a, 1, 0.398, 0.2, 0.024, 0.046)
        band(orange, 1.36, 0.51, 0.105, 12)
    else:
        turn("Chine", white, [(0.16, 1.035), (0.36, 1.035), (0.69, 0.89)], 8, 0.022)
        turn("Visor", ink, [(0.66, 0.91), (1.18, 0.595)], 8)
        turn("Glazing", glass, [(0.74, 0.869), (1.1, 0.65)], 8)
        turn("Crown", white, [(1.14, 0.64), (1.41, 0.416)], 8, 0.018)
        for a in angles(8):
            box(orange, a, 0.921, 0.445, 0.165, 0.061, 0.44).rotation_euler.x = -0.4
            rod(ink, radial(a + 0.393, 0.91, 0.677), radial(a + 0.393, 0.6, 1.16), 0.027)
    band(ink, 1.445, 0.369, 0.09)
    band(silver, 1.497, 0.313, 0.035)
    band(ink, 1.52, 0.232, 0.022)


def parachute(i, seat=1.531, gap=None):
    # Same mating plane for all three packs. Zero local offset seats the pack.
    socket = bpy.data.objects.new("Main parachute mount", None)
    socket.parent = root
    socket.location.z = seat
    socket.empty_display_type = "ARROWS"
    socket.empty_display_size = 0.18
    group.objects.link(socket)
    part("Packed main", 0)
    root.parent = socket
    root.location = (0, 0, (0 if assembled else 0.33) if gap is None else gap)
    root.rotation_euler.z = 0
    band(steel, 0.037, 0.363, 0.074)
    if i == 0:
        turn(
            "Dome",
            orange,
            [
                (0.067, 0.374),
                (0.18, 0.374),
                (0.29, 0.352),
                (0.384, 0.295),
                (0.466, 0.189),
                (0.505, 0.082),
                (0.511, 0.02),
            ],
        )
        band(white, 0.154, 0.38, 0.094)
    elif i == 1:
        turn("Canister", ink, [(0.07, 0.382), (0.29, 0.382), (0.4, 0.29)], 12)
        for a in angles(6):
            box(orange, a, 0.358, 0.21, 0.271, 0.084, 0.25, 0.032)
            box(steel, a, 0.403, 0.21, 0.092, 0.033, 0.17)
        band(white, 0.395, 0.318, 0.075, 12)
        band(orange, 0.449, 0.213, 0.049, 12)
    else:
        turn("Fairing", white, [(0.067, 0.395), (0.18, 0.395), (0.56, 0.128)], 8, 0.014)
        turn("Tip", orange, [(0.374, 0.269), (0.584, 0.123)], 8, 0.009)


def tank(i, h, radius=1, count=8):
    part("Propellant tank", base)
    root.name = f"Tank {radius * 2:g} m"
    root.scale = (radius, radius, 1)
    n = [64, 32, count][i]
    step = tau / (2 * count)
    for z in (0.05, h - 0.05):
        band(ink, z, 1, 0.1, n)
        flange(0 if z < h / 2 else h, -1 if z < h / 2 else 1)
    if i == 0:
        turn("Enamel", white, [(0.09, 0.96), (0.19, 1), (h - 0.19, 1), (h - 0.09, 0.96)])
        band(orange, h - 0.443, 1.008, 0.415)
        band(orange, h - 0.726, 1.008, 0.057)
        band(steel, 0.22, 1.004, 0.046)
        for a in angles(round(32 * radius)):
            box(silver, a, 1, 0.34, 0.036, 0.019, 0.103)
        for a in angles(round(3 * radius)):
            box(white, a, 1, h / 2, 0.216 / radius, 0.111, h - 0.23, 0.052)
            box(ink, a, 1.059, 0.76, 0.135 / radius, 0.024, 0.52)
            for j in range(5):
                box(light if j < 3 else steel, a, 1.076, 0.581 + j * 0.088, 0.081 / radius, 0.014, 0.046)
    elif i == 1:
        cell_radius = 0.966 * sin(step) / (1 + sin(step))
        orbit = 0.966 - cell_radius
        band(ink, h / 2, orbit, h - 0.14)
        for a in angles(count):
            vessel = turn(
                "Cell",
                white,
                [
                    (0.16, 0.14),
                    (0.23, 0.23),
                    (0.36, 0.27),
                    (h - 0.36, 0.27),
                    (h - 0.23, 0.23),
                    (h - 0.16, 0.14),
                ],
            )
            vessel.scale = (cell_radius / 0.27, cell_radius / 0.27, 1)
            vessel.location = radial(a, orbit, 0)
            for z in (0.41, h - 0.41):
                band(copper, z, cell_radius + 0.009, 0.084, 32).location = vessel.location
            box(steel, a + step, 0.904, h / 2, 0.084, 0.112, h - 0.25)
            for z in (0.21, h - 0.21):
                box(orange, a + step, 0.951, z, 0.157, 0.126, 0.29)
            knee = radial(a, 1.006, h / 2)
            rod(silver, radial(a - step, 1.004, 0.24), knee, 0.03)
            rod(silver, knee, radial(a + step, 1.004, h - 0.24), 0.03)
            box(steel, a, 1.003, h / 2, 0.134, 0.091, 0.165)
            box(copper, a, 1.053, h / 2, 0.073, 0.024, 0.087)
        for z in (0.145, h - 0.145):
            band(orange, z, 1.016, 0.124)
    else:
        face = cos(step)
        band(ink, h / 2, 0.976, h - 0.18, n)
        for a in angles(n):
            for sign in (-1, 1):
                z = h / 2 + sign * (h / 4 - 0.045)
                box(white, a, face - 0.011, z, 1.83 * sin(step), 0.1, h / 2 - 0.191, 0.044)
            box(orange, a + step, 0.993, h / 2, 0.098, 0.08, h - 0.344, 0.027)
            box(steel, a, face + 0.037, h / 2, 0.384 / radius, 0.042, 0.133)
            box(light, a, face + 0.061, h / 2, 0.218 / radius, 0.021, 0.035)
            for j in range(5):
                box(ink, a, face + 0.041, 0.356 + 0.059 * j, 0.4 / radius, 0.016, 0.032)


def joint(i):
    part("Inline separator", 1.481 if assembled else 1.78)
    n = [64, 16, 8][i]
    ring(rust, 0.145, 0.79, 0.892, 0.237, n)
    for z in (0.042, 0.25):
        ring([white, silver, ink][i], z, 0.74, 1.015, 0.081, n)
    for a in angles([16, 12, 8][i]):
        if i == 1:
            rod(orange, radial(a, 0.965, 0.066), radial(a + 0.29, 0.965, 0.23), 0.049)
        else:
            box(orange, a, 0.951, 0.146, [0.223, 0, 0.554][i], 0.108, 0.144)
            box(ink, a, 1.012, 0.146, 0.056, 0.025, 0.075)


def engine(i):
    part("Engine", 0)
    band(ink, 1.426, 1, 0.109)
    flange(1.481, 1)
    band(orange, 1.33, 0.96, 0.104, [64, 16, 8][i])
    turn("Thrust plate", steel, [(1.08, 0.49), (1.29, 0.925)])
    for a in angles(8):
        rod(silver, radial(a, 0.47, 0.905), radial(a, 0.87, 1.285), 0.048)
        box(white, a, 0.891, 1.215, 0.245, 0.147, 0.184).rotation_euler.x = 0.46
    count = [1, 4, 1][i]
    for a in angles(count):
        p = radial(a + 0.785, 0.454 if count > 1 else 0, 0)
        r = [0.716, 0.306, 0.796][i]
        n = 12 if i == 2 else 48
        bell = turn(
            "Expansion nozzle",
            ink if i != 1 else steel,
            [
                (0.81, 0.32 * r),
                (0.55, 0.52 * r),
                (0.28, 0.81 * r),
                (0, 0.95 * r),
                (0, r),
                (0.28, 0.854 * r),
                (0.55, 0.58 * r),
                (0.735, 0.41 * r),
                (0.825, 0.43 * r),
            ],
            n,
        )
        bell.location = p
        for z, size, h, mat in [
            (0.033, 1.01, 0.065, silver),
            (0.29, 0.865, 0.036, copper),
            (0.752, 0.475, 0.094, copper),
            (0.961, 0.453, 0.344, steel),
            (1.07, 0.51, 0.094, silver),
        ]:
            ring(mat, z, r * (size - 0.065), r * size, h, n).location = p
        for j in angles(8):
            rod(copper, p + radial(j, 0.494 * r, 0.751), p + radial(j, 0.662 * r, 1.162), 0.024)
        if i == 2:
            for j in angles(12):
                rib = [
                    radial(j, radius, z)
                    for z, radius in [(0.04, 0.79), (0.28, 0.68), (0.55, 0.465), (0.748, 0.33)]
                ]
                for start, end in pairwise(rib):
                    rod(silver, start, end, 0.021)


if __name__ == "__main__":
    for i, name in enumerate(["A • Mariner", "B • Foundry", "C • Prism"]):
        group = bpy.data.collections.new(name)
        scene.collection.children.link(group)
        if widths:
            x = (i - 1) * 3.95
            for row, (radius, count) in enumerate([(0.625, 6), (1, 8), (1.625, 12)]):
                tank(i, 2.4, radius, count)
                root.location.z = 6.5 - row * 3.25
            continue
        x = (i - 1) * 3
        pod(i)
        parachute(i)
        tank(i, height)
        joint(i)
        engine(i)

    target = Vector((0, 0, 4.45 if widths else 4.16 if assembled else 3.88))


    def aim(obj, pos):
        scene.collection.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (target - Vector(pos)).to_track_quat("-Z", "Y").to_euler()


    camera = bpy.data.cameras.new("Study")
    scene.camera = bpy.data.objects.new("Study", camera)
    aim(scene.camera, (0, -30, 9))
    camera.type = "ORTHO"
    camera.ortho_scale = 11.85 if widths else 9.0
    for pos, power, size, color in [
        ((-7, -4, 10), 1450, 4, (1, 0.89, 0.78)),
        ((6, -4, 5), 820, 4, (0.63, 0.81, 1)),
        ((0, -6, 1), 280, 5, (0.77, 0.86, 1)),
        ((1, 3, 8), 1700, 4, (0.76, 0.88, 1)),
    ]:
        data = bpy.data.lights.new("Softbox", "AREA")
        data.energy, data.size, data.color = power, size, color
        aim(bpy.data.objects.new("Softbox", data), pos)

    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.033, 0.052, 0.085)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 1800, 1500 if widths else 1800 if assembled else 1700
    stem = "Widths" if widths else "Assembled" if assembled else "Parts"
    scene.render.filepath = str(out / (stem + ".png"))
    bpy.ops.wm.save_as_mainfile(filepath=str(out / (stem + ".blend")))
    bpy.ops.render.render(write_still=True)

    if not assembled and not widths:
        # Inspect each rear face and underside without changing the saved scene.
        for obj in scene.objects:
            if obj.type == "EMPTY" and not obj.parent:
                obj.rotation_euler.z += radians(157)
                obj.location.z = obj.location.z * 1.36 + (0.38 if obj.location.z >= 2.46 else 0)
            elif obj.name.startswith("Packed main"):
                obj.location.z += 0.32
        target.z = 5.31
        scene.camera.location = (0, -20, -5)
        scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.ortho_scale = 11.3
        scene.render.resolution_y = 1850
        scene.render.filepath = str(out / "Underside.png")
        bpy.ops.render.render(write_still=True)
