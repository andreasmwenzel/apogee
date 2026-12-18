"""Nine role-specific silhouette studies. Run in Blender 4.5 from the repo root."""

import sys
from itertools import pairwise
from math import cos, pi, radians, sin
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
    flange,
    glass,
    ink,
    orange,
    out,
    parachute,
    part,
    radial,
    ring,
    rod,
    rust,
    scene,
    silver,
    steel,
    turn,
    white,
)

foil = finish("Blanket", "de9e38", 0.63, 0.42)
carbon = finish("Carbon", "292b32", 0.24, 0.48)
alloy = finish("Brushed alloy", "c6d2da", 0.88, 0.24)
jade = finish("Oxide", "215257", 0.31)
foam = finish("Insulation", "bd6236", 0, 0.68)
blue = finish("Radiator", "233963", 0.55)


def oval(mat, z, r, h, offset=(0, 0, 0), n=48):
    obj = turn(
        "Pressure vessel", mat, [(z + h * sin(t * pi / 32), r * cos(t * pi / 32)) for t in range(-15, 16)], n
    )
    obj.location = offset
    return obj


def vane(mat, a, outline, thick=0.08):
    n = len(outline)
    verts = [(x, -r, z) for x in (-thick / 2, thick / 2) for r, z in outline]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    faces.extend((j, j + n, (j + 1) % n + n, (j + 1) % n) for j in range(n))
    obj = p.mesh("Blade", verts, faces, mat, 0.017)
    obj.rotation_euler.z = a
    return obj


def window(a, r, z, w, h, frame=white, tilt=0):
    for m, d, k in [(ink, 0, 1.1), (frame, 0.035, 1), (glass, 0.074, 0.79)]:
        box(
            m, a, r + d * cos(tilt), z - d * sin(tilt), w * k, 0.085, h * k, min(0.04, h * 0.1)
        ).rotation_euler.x = tilt


def nozzle(a, orbit, r, h, mat, z=0):
    pos = radial(a, orbit, z)
    turn(
        "Bell",
        mat,
        [
            (h * 0.82, r * 0.31),
            (0.36 * h, 0.76 * r),
            (0, 0.93 * r),
            (0, r),
            (0.38 * h, 0.82 * r),
            (0.8 * h, 0.38 * r),
            (0.88 * h, 0.42 * r),
        ],
    ).location = pos
    for t, k, m in [(0.037, 1.01, silver), (0.41, 0.82, copper), (0.79, 0.435, silver)]:
        ring(m, h * t, r * (k - 0.075), r * k, 0.047).location = pos
    band(steel, 0.91 * h, 0.405 * r, 0.22 * h).location = pos
    for j in angles(5):
        rod(copper, pos + radial(j, 0.45 * r, h * 0.77), pos + radial(j, 0.55 * r, h), 0.022)


def drive(i):
    part("Propulsion", 0)
    h, number, orbit, r, mat = [
        (1.05, 1, 0, 0.71, ink),
        (0.89, 3, 0.61, 0.39, steel),
        (0.64, 2, 0.46, 0.413, carbon),
        (1.42, 1, 0, 0.89, steel),
        (0.74, 1, 0, 0.55, ink),
        (1.16, 4, 0.61, 0.396, alloy),
        (0.88, 6, 0.647, 0.304, ink),
        (0.59, 8, 0.715, 0.251, steel),
        (1.48, 1, 0, 0.81, carbon),
    ][i]
    for a in angles(number):
        nozzle(a + pi / 2, orbit, r, h, mat)
    if i == 6:
        nozzle(0, 0, 0.307, h, steel)
    if i == 7:
        turn("Aerospike", copper, [(0.065, 0.066), (0.47, 0.39), (0.62, 0.43)])
    for a in angles(8):
        rod(silver, radial(a, 0.42, h * 0.81), radial(a, 0.9, h + 0.19), 0.041)
    turn(
        "Skirt",
        [orange, ink, carbon, alloy, foil, jade, steel, white, silver][i],
        [(h - 0.025, 0.74), (h + 0.16, 1), (h + 0.27, 1)],
        12 if i in (1, 4, 8) else 64,
    )
    band(ink, h + 0.28, 1, 0.07)
    flange(h + 0.315, 1)
    return h + 0.315


def spine(h, r, n, mat):
    for a in angles(n):
        rod(mat, radial(a, r, 0.06), radial(a, r, h - 0.06), 0.052)
        for j in range(3):
            rod(
                silver, radial(a, r, j * h / 3), radial(a + (-1) ** j * 2 * pi / n, r, (j + 1) * h / 3), 0.031
            )


def hull(i, h, exposed_tanks=True):
    band(ink, 0.065, 1, 0.13)
    band(ink, h - 0.065, 1, 0.13)
    flange(0, -1)
    flange(h, 1)
    if i == 0:
        turn("Monocoque", white, [(0.08, 1), (1.21, 0.94), (h - 0.11, 1)])
        band(orange, h - 0.56, 1.008, 0.73)
        for a in angles(4):
            vane(orange, a, [(0.91, 0.12), (1.85, -0.98), (1.68, 0.14), (0.926, 2.11)], 0.12)
            vane(ink, a, [(1.71, -0.8), (1.85, -0.98), (1.68, 0.14), (1.59, 0.35)], 0.136)
            box(steel, a, 0.954, h * 0.56, 0.077, 0.091, h * 0.75)
            for j in range(6):
                box(ink, a + 0.45, 0.962, 1.34 + 0.112 * j, 0.43, 0.049, 0.053)
    elif i == 1:
        band(steel, h / 2, 0.31, h)
        spine(h, 0.62, 4, orange)
        for a in angles(4):
            o = radial(a + pi / 4, 0.78, 0)
            oval(white, h / 2, 0.54, h * 0.46, o)
            band(jade, h / 2, 0.55, 0.32).location = o
            for z in (0.25, h - 0.25):
                rod(copper, radial(a + pi / 4, 0.28, z), radial(a + pi / 4, 0.81, z), 0.07)
    elif i == 2:
        band(carbon, h / 2, 1, h - 0.1)
        for a in (pi / 2, 3 * pi / 2):
            vane(white, a, [(0.79, 0.09), (2.98, -0.24), (2.86, 0.29), (0.81, h - 0.21)], 0.19)
            vane(orange, a, [(2.58, -0.18), (3, -0.24), (2.86, 0.29), (2.58, 0.69)], 0.207)
            box(ink, a, 1.02, 1.15, 0.51, 0.39, 2.68, 0.17)
            box(orange, a, 1.02, 2.26, 0.52, 0.4, 0.23, 0.05)
        for a in (0, pi):
            box(white, a, 0.945, h * 0.52, 0.84, 0.194, h * 0.9, 0.09)
            for j in range(5):
                box(ink, a, 1.049, 0.52 + j * 0.127, 0.55, 0.028, 0.062)
        vane(orange, pi, [(0.9, 0.08), (1.94, -0.21), (1.83, 0.64), (0.944, 2.39)], 0.12)
    elif i == 3:
        band(alloy, h / 2, 0.988, h - 0.12)
        for z in (0.42, h - 0.46):
            band(steel, z, 1, 0.53)
            for a in angles(56):
                box(alloy, a, 1, z, 0.047, 0.055, 0.52)
        for z in (1.1, 1.19, h - 1.11):
            band(ink, z, 1, 0.043)
        for a in angles(3):
            box(orange, a, 1, h / 2, 0.157, 0.077, h - 0.24)
            box(steel, a, 1.045, 1.71, 0.246, 0.14, 0.46, 0.065)
        band(orange, 2.87, 1.004, 0.34)
    elif i == 4:
        band(foil, h / 2, 1, h - 0.09, 8)
        for a in angles(4):
            if exposed_tanks:
                o = radial(a, 0.986, 0)
                oval(silver, h / 2, 0.406, 0.59, o)
                band(ink, h / 2, 0.421, 0.106).location = o
            b = a + pi / 4
            foot = radial(b, 1.94, -1.455)
            rod(steel, radial(b, 1, h - 0.14), foot, 0.071)
            rod(orange, radial(b, 1, h - 0.14), radial(b, 1.36, 0.31), 0.102)
            for sign in (-1, 1):
                rod(white, radial(b + sign * 0.5, 0.97, 0.142), radial(b, 1.75, -0.876), 0.042)
            turn("Foot", ink, [(-0.07, 0.298), (0.055, 0.19), (0.12, 0.075)]).location = foot
    elif i == 5:
        for j in range(2):
            z = h * (0.25 + 0.5 * j)
            oval(jade, z, 1.116, h * 0.238)
            band(white, z, 1.124, 0.277)
            band(orange, z + 0.18, 1.111, 0.051)
        band(steel, h / 2, 0.427, h)
        for a in angles(3):
            rod(white, radial(a, 1.15, 0), radial(a, 1.15, h), 0.063)
            box(orange, a, 1.138, h * 0.5, 0.231, 0.17, 0.515, 0.068)
            for z in (0.12, h - 0.12):
                box(steel, a, 1, z, 0.26, 0.406, 0.18)
    elif i == 6:
        band(foam, h / 2, 0.994, h - 0.12)
        for z in (0.43, h - 0.38):
            band(white, z, 1.009, 0.487)
            for a in angles(48):
                box(white, a, 1.014, z, 0.04, 0.046, 0.443)
        for a in angles(4):
            box(white, a, 1.008, h * 0.5, 0.124, 0.102, h - 0.23)
            for z in (1.08, h - 1.08):
                box(ink, a, 1.054, z, 0.205, 0.1, 0.17)
            vane(ink, a + 0.785, [(0.953, 0.1), (1.4, -0.23), (1.35, 0.16), (0.982, 0.85)])
        for j in range(6):
            band(rust, j * 0.455 + 1.29, 0.998, 0.016)
    elif i == 7:
        turn("Habitat", white, [(0.093, 0.986), (0.59, 1.18), (h - 0.48, 1.18), (h - 0.1, 0.971)])
        for z in (0.77, 1.53, 2.29):
            band(ink, z, 1.187, 0.32)
            for a in angles(20):
                box(glass, a, 1.183, z, 0.267, 0.051, 0.211, 0.024)
                box(white, a + pi / 20, 1.176, z, 0.07, 0.058, 0.33)
        for a in angles(4):
            box(orange, a + pi / 20, 1.17, h / 2, 0.179, 0.114, h - 0.79, 0.055)
        band(copper, 0.473, 1.146, 0.088)
    else:
        band(steel, h / 2, 0.242, h)
        spine(h, 0.48, 6, white)
        for z in (0.46, h - 0.46):
            band(foil, z, 0.944, 0.576, 16)
            for d in (-0.315, 0.315):
                band(steel, z + d, 0.98, 0.083)
        for a in angles(4):
            box(ink, a, 1.095, h / 2, 0.085, 1.27, h - 1.65)
            for side in (-0.05, 0.05):
                for j in range(7):
                    panel = box(
                        blue, a, 1.105, 0.99 + j * (h - 1.65) / 7, 0.021, 1.164, (h - 1.65) / 7 - 0.035
                    )
                    panel.location += radial(a + pi / 2, side, 0)
            for z in (0.855, h - 0.855):
                box(copper, a, 1.08, z, 0.123, 1.38, 0.074)


def cabin(i):
    flange(0, -1)
    band(ink, 0.08, 1, 0.16)
    if i == 0:
        turn("Ogive", white, [(0.14, 1), (0.45, 1), (1.44, 0.787), (2.21, 0.514), (2.58, 0.365)])
        for a in angles(4):
            window(a, 0.861, 1.09, 0.511, 0.887, ink, -0.209)
        band(orange, 0.337, 1.013, 0.23)
        return 2.58
    if i == 1:
        oval(jade, 1.14, 1.156, 1.133)
        band(silver, 0.31, 0.883, 0.336)
        for a in angles(5):
            for m, d, r in [(white, 1.139, 0.435), (ink, 1.196, 0.34), (glass, 1.23, 0.285)]:
                rod(m, radial(a, 0.95, 1.222), radial(a, d, 1.222), r)
            arc = [
                radial(a + pi / 5, 1.18 * cos(t * 0.154), 1.14 + 1.15 * sin(t * 0.154)) for t in range(-5, 8)
            ]
            for start, end in pairwise(arc):
                rod(orange, start, end, 0.039)
        return 2.195
    if i == 2:
        turn("Nose", carbon, [(0.14, 1), (0.68, 1), (1.5, 0.81), (2.38, 0.485), (2.78, 0.362)])
        for mat, d, w, h in [
            (white, 0.715, 0.721, 1.165),
            (ink, 0.83, 0.637, 1.038),
            (glass, 0.89, 0.58, 0.963),
        ]:
            o = oval(mat, 1.327, w, h)
            o.scale.y = 0.66
            o.location.y = -d - 0.39
            o.rotation_euler.x = -0.301
        for a in (pi / 2, 3 * pi / 2):
            window(a, 0.871, 1.168, 0.53, 0.46, white, -0.227)
        band(orange, 2.426, 0.49, 0.126)
        return 2.78
    if i == 3:
        turn("Bell cabin", alloy, [(0.136, 1), (0.35, 1.093), (0.55, 1.053), (1.55, 0.628), (1.89, 0.431)])
        band(carbon, 0.305, 1.101, 0.185)
        for a in angles(6):
            window(a, 0.819, 1.103, 0.55, 0.38, ink, -0.399)
            box(orange, a, 0.984, 0.677, 0.069, 0.056, 0.296).rotation_euler.x = -0.399
        return 1.89
    if i == 4:
        band(steel, 0.823, 0.96, 1.436, 8)
        for a in angles(4):
            box(white, a, 0.84, 0.943, 1.117, 0.341, 1.17, 0.104)
            window(a, 1.032, 1.13, 0.918, 0.595, ink)
            box(orange, a, 1.026, 0.575, 0.71, 0.058, 0.11)
            rod(silver, radial(a + 0.785, 1, 0.144), radial(a + 0.785, 1, 1.627), 0.044)
            rod(white, radial(a + 0.785, 1, 1.543), radial(a + 0.785, 1.29, 2.211), 0.022)
            oval(orange, 2.211, 0.068, 0.068, radial(a + 0.785, 1.29, 0))
        turn("Roof", white, [(1.5, 1.049), (1.73, 0.73), (1.8, 0.43)], 8)
        return 1.8
    if i == 5:
        band(jade, 0.435, 1, 0.604)
        turn("Bridge", white, [(0.654, 1), (0.878, 1.21), (1.344, 1.21), (1.606, 0.726), (1.738, 0.366)], 12)
        for a in angles(12):
            window(a, 1.164, 1.116, 0.587, 0.432, ink)
            box(silver, a, 1, 0.434, 0.36, 0.083, 0.356)
        band(orange, 0.722, 1.086, 0.143)
        return 1.738
    if i == 6:
        turn("Transition", white, [(0.121, 1), (0.605, 0.677), (0.878, 0.677), (1.361, 0.389)])
        band(ink, 0.604, 0.719, 0.135)
        for a in angles(6):
            window(a, 0.588, 0.986, 0.322, 0.245, ink, -0.49)
            box(ink, a, 0.869, 0.326, 0.207, 0.056, 0.359).rotation_euler.x = -0.58
        return 1.361
    if i == 7:
        turn("Crown", white, [(0.12, 1), (0.311, 1.13), (0.532, 1.14), (0.83, 0.865), (1.066, 0.373)])
        turn("Observation", glass, [(0.348, 1.148), (0.546, 1.165), (0.764, 0.961)])
        for a in angles(12):
            rod(silver, radial(a, 1.154, 0.325), radial(a, 1.165, 0.544), 0.024)
            rod(silver, radial(a, 1.165, 0.544), radial(a, 0.947, 0.781), 0.024)
        band(orange, 0.255, 1.121, 0.11)
        return 1.066
    band(foil, 0.321, 0.825, 0.428, 12)
    oval(white, 1.098, 0.796, 0.794)
    for a in angles(4):
        window(a, 0.761, 1.176, 0.532, 0.327, steel)
        box(steel, a + 0.785, 0.784, 0.847, 0.217, 0.21, 0.692)
        rod(orange, radial(a + pi / 4, 0.81, 1.19), radial(a + pi / 4, 0.69, 1.61), 0.036)
        rod(orange, radial(a + pi / 4, 0.69, 1.61), radial(a + pi / 4, 0.38, 1.806), 0.036)
    return 1.798


if __name__ == "__main__":
    families = [
        ("D Kestrel", "E Beetle", "F Skimmer"),
        ("G Argent", "H Crater", "I Pelagic"),
        ("J Summit", "K Arcade", "L Farpoint"),
    ]
    sizes = [0.625, 1, 1.625]
    heights = [5.16, 3.84, 4.03, 4.63, 1.55, 3.67, 4.74, 3.08, 4.61]
    rows = []
    for row, names in enumerate(families):
        row_group = bpy.data.collections.new(["Light", "Medium", "Heavy"][row])
        scene.collection.children.link(row_group)
        rows.append(row_group)
        radius = sizes[row]
        for col, name in enumerate(names):
            i = 3 * row + col
            p.group = bpy.data.collections.new(name)
            row_group.children.link(p.group)
            p.x = 0
            base = drive(i)
            part("Separator", base)
            ring(steel, 0.104, 0.79, 1, 0.208)
            for a in angles([8, 5, 6, 12, 4, 6, 16, 8, 6][i]):
                box(orange, a, 1, 0.102, 0.171, 0.081, 0.147)
            part("Body", base + 0.208)
            hull(i, heights[i])
            part("Cabin", base + 0.208 + heights[i])
            seat = cabin(i)
            band(ink, seat, 0.386, 0.097)
            parachute([2, 0, 2, 1, 1, 0, 2, 0, 1][i], seat + 0.0485, 0)
            for obj in p.group.objects:
                if not obj.parent:
                    obj.location.z *= radius
                    obj.location.x = radius * [[-5.0, -1.05, 3.65], [-4.21, 0, 4.21], [-3.94, 0, 3.94]][row][col]
                    obj.location.y = row * 19
                    obj.scale = (radius,) * 3
                    obj.rotation_euler.z = radians([-14, -11, -13, -19, -15, -13, -17, -13, -26][i])


    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.036, 0.058, 0.093)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 6
    scene.cycles.use_denoising = True
    camera = bpy.data.cameras.new("Lineup")
    scene.camera = bpy.data.objects.new("Lineup", camera)
    scene.collection.objects.link(scene.camera)
    camera.type = "ORTHO"
    lights = []
    for pos, power, size, color in [
        ((-6, -6, 11), 1740, 5, (1, 0.91, 0.82)),
        ((6, -5, 6), 1120, 4, (0.64, 0.82, 1)),
        ((0, -6, 1), 382, 5, (0.77, 0.86, 1)),
        ((1, 4, 9), 2150, 4, (0.76, 0.88, 1)),
    ]:
        data = bpy.data.lights.new("Panel", "AREA")
        data.color = color
        obj = bpy.data.objects.new("Panel", data)
        scene.collection.objects.link(obj)
        lights.append((obj, Vector(pos), power, size))


    def stage(row, rear):
        r = sizes[row]
        center = Vector((0, row * 19, 0))
        target = center + Vector((0, 0, [5.12, 4.52, 4.36][row] * r))
        for collection in rows:
            collection.hide_render = collection != rows[row]
        for obj, pos, power, size in lights:
            obj.data.energy = power * r * r
            obj.data.size = size * r
            obj.location = center + pos * r
            obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
        scene.camera.location = target + Vector((0, 30 if rear else -30, -7 if rear else 3.6)) * r
        scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.ortho_scale = [14.1, 12.63, 11.82][row] * r
        scene.render.resolution_x = 1536
        scene.render.resolution_y = [1220, 1200, 1250][row]
        scene.render.filepath = str(out / (rows[row].name + ("Rear" if rear else "") + ".png"))


    stage(0, False)
    bpy.ops.wm.save_as_mainfile(filepath=str(out / "Fleet.blend"))
    for rear in [False, True]:
        for row, collection in enumerate(rows):
            if rear:
                # Hold the comparison order when the camera crosses the centerline.
                for obj in collection.all_objects:
                    if not obj.parent:
                        obj.location.x *= -1
            stage(row, rear)
            bpy.ops.render.render(write_still=True)

    # Put every class on the same baseline, at physical scale.
    for collection, positions in zip(
        rows, [[-15.4, -13, -9.78], [-6.22, -2.73, 1.12], [5.08, 9.54, 15.05]], strict=True
    ):
        collection.hide_render = False
        for family, offset in zip(collection.children, positions, strict=True):
            for obj in family.objects:
                if not obj.parent:
                    obj.location.x = offset
                    obj.location.y = 0
                    if family.name.startswith("H "):
                        obj.location.z += 0.262
    for obj, pos, power, size in lights:
        obj.location = pos * 3
        obj.data.energy = power * 10
        obj.data.size = size * 3
        obj.rotation_euler = (Vector((0, 0, 7)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera.location = (0, -56, 7.1)
    scene.camera.rotation_euler = (pi / 2, 0, 0)
    camera.ortho_scale = 37.4
    scene.render.resolution_x, scene.render.resolution_y = 2700, 1160
    scene.render.filepath = str(out / "Lineup.png")
    bpy.ops.render.render(write_still=True)
