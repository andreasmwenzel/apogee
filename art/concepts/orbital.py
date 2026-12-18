"""Second pass on the five selected vehicles, in metres at the collection level."""

import sys
from math import pi, radians
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import parts as p
from parts import (
    angles,
    band,
    box,
    ink,
    orange,
    out,
    parachute,
    part,
    radial,
    rod,
    scene,
    silver,
    steel,
    turn,
    white,
)

from fleet import alloy, blue, carbon, drive, foil, hull, nozzle, vane, window


def jets(a, z, r=1):
    box(steel, a, r, z, 0.382, 0.226, 0.27, 0.04)
    for dx in (-0.094, 0.094):
        offset = radial(a + pi / 2, dx, 0)
        for m, d, w in [(silver, 0.158, 0.079), (carbon, 0.17, 0.055)]:
            rod(m, radial(a, r + 0.103, z) + offset, radial(a, r + d, z) + offset, w)
    for b in (a - pi / 2, a + pi / 2):
        start = radial(a, r + 0.027, z)
        rod(ink, start, start + radial(b, 0.26, 0), 0.065)


def socket(z, style):
    band(steel, z, 0.39, 0.084)
    parachute(style, z + 0.042, 0)


def kestrel():
    part("Orbital adapter", 0)
    nozzle(0, 0, 0.581, 0.77, carbon)
    turn("Radiator", white, [(0.65, 0.81), (0.79, 1), (1.99, 0.962), (2.47, 0.913)])
    band(ink, 0.798, 1.015, 0.103)
    band(orange, 1.991, 0.975, 0.164)
    for a in angles(32):
        box(silver, a, 0.982, 1.363, 0.029, 0.037, 0.931).rotation_euler.x = -0.032
    for a in angles(4):
        jets(a, 1.1)
        box(ink, a, 0.945, 2.215, 0.244, 0.04, 0.136)
        box(orange, a, 0.969, 2.215, 0.173, 0.022, 0.04)
    part("Return capsule", 2.47)
    band(ink, 0.07, 0.957, 0.14)
    turn("Ablator", carbon, [(0.112, 0.955), (0.29, 0.955), (1.65, 0.531), (1.84, 0.482)])
    for a in angles(36):
        box(steel, a, 0.747, 0.977, 0.023, 0.049, 1.41).rotation_euler.x = -0.302
    for a in (-0.453, 0.453, pi):
        window(a, 0.717, 1.031, 0.449, 0.612, white, -0.302)
    band(orange, 0.266, 0.964, 0.088)
    band(white, 1.872, 0.504, 0.27)
    for a in angles(8):
        rod(ink, radial(a, 0.482, 1.879), radial(a, 0.521, 1.879), 0.059)
    band(ink, 2.137, 0.444, 0.275)
    socket(2.286, 2)


def skimmer():
    part("Deorbit pallet", 0)
    for a in (pi / 2, -pi / 2):
        nozzle(a, 0.423, 0.34, 0.55, steel)
    band(ink, 0.63, 0.974, 0.28, 12)
    band(orange, 0.797, 1, 0.094, 12)
    part("Lifting body", 0.844)
    # Cross sections widen at the flat tiled belly and narrow at the dorsal spine.
    profile = [
        (-1, 0.33),
        (-0.73, -0.595),
        (-0.39, -0.834),
        (0.39, -0.834),
        (0.73, -0.595),
        (1, 0.33),
        (0.74, 0.663),
        (-0.74, 0.663),
    ]
    stations = [(0, 1.07), (0.55, 1.17), (1.76, 1.11), (2.83, 0.875), (3.52, 0.562), (3.85, 0.382)]
    verts = [(x * r, y * r, z) for z, r in stations for x, y in profile]
    faces = [
        (k + i, k + (i + 1) % 8, k + 8 + (i + 1) % 8, k + 8 + i) for k in range(0, 40, 8) for i in range(8)
    ]
    body = p.mesh(
        "Thermal shell", verts, faces + [tuple(reversed(range(8))), tuple(range(40, 48))], white, 0.048
    )
    body.data.materials.append(carbon)
    for f in body.data.polygons:
        f.material_index = int(f.index % 8 in (5, 6, 7) or f.index >= 32)
    for a in (-pi / 2, pi / 2):
        vane(carbon, a, [(0.736, 0.04), (2.01, -0.171), (1.85, 0.495), (0.923, 2.17)], 0.19)
        vane(orange, a, [(1.59, -0.054), (1.963, 0.031), (1.86, 0.481), (1.569, 0.986)], 0.205)
        box(steel, a, 1.326, 0.003, 0.184, 0.61, 0.349, 0.03)
        jets(a, 0.833, 1.033)
    for sign in (-1, 1):
        window(0.554 * sign, 0.83, 2.648, 0.522, 0.491, ink, -0.182)
        for j in range(5):
            box(ink, 0, -0.754, 0.45 + j * 0.251, 0.747, 0.057, 0.218).location.x = sign * 0.388
    for a in (-0.274, 0.274):
        for j in range(4):
            box(steel, a, 0.995 - 0.012 * j, 0.667 + 0.126 * j, 0.258, 0.043, 0.053)
    box(orange, 0, 0.958, 1.041, 0.131, 0.049, 1.503)
    socket(3.85, 1)


def argent():
    part("Vacuum propulsion", 0)
    nozzle(0, 0, 0.756, 1.094, steel)
    for a in angles(8):
        nozzle(a, 0.78, 0.148, 0.472, ink, 0.574)
    part("Power and service", 1.046)
    band(silver, 1, 1, 2)
    for z in (0.116, 1.889):
        band(ink, z, 1.036, 0.193)
        band(orange, z, 1.043, 0.049)
    for a in angles(12):
        box(white, a, 0.998, 1, 0.478, 0.087, 1.481)
        for j in range(5):
            box(silver, a, 1.044, 0.476 + j * 0.097, 0.34, 0.021, 0.034)
    for a in angles(4):
        jets(a, 1.427, 1.085)
    for s in (-1, 1):
        for t in (-1, 1):
            v = Vector((s, 0, t * 0.393)).normalized()
            start = Vector((s * 0.978, 0, 1 + t * 0.322))
            rod(steel, start, start + v * 2.44, 0.05)
            for j in range(3):
                center = start + v * (0.778 + j * 0.664)
                for m, y, w, h in [
                    (alloy, 0, 0.653, 0.753),
                    (blue, -0.042, 0.607, 0.687),
                    (blue, 0.042, 0.607, 0.687),
                ]:
                    o = box(m, 0, 0, 0, w, 0.047, h)
                    o.location = center + Vector((0, y, 0))
                    o.rotation_euler.y = -s * t * 0.3745
                for y in (-0.07, 0.07):
                    o = box(silver, 0, 0, 0, 0.014, 0.012, 0.677)
                    o.location = center + Vector((0, y, 0))
                    o.rotation_euler.y = -s * t * 0.3745
    part("Crew module", 3.046)
    band(carbon, 0.147, 1.152, 0.294)
    turn("Shoulder", alloy, [(0.255, 1.149), (0.49, 1.125), (1.59, 0.44)])
    for a in angles(8):
        window(a, 0.821, 1, 0.386, 0.248, ink, -0.556)
        box(orange, a, 1.094, 0.509, 0.083, 0.059, 0.241).rotation_euler.x = -0.556
    socket(1.598, 0)


def crater():
    drive(4)
    part("Landing platform", 1.263)
    hull(4, 1.44, exposed_tanks=False)
    for a in angles(4):
        box(foil, a, 0.988, 0.723, 0.785, 0.847, 1.121, 0.053)
        for z in (0.29, 1.164):
            box(ink, a, 1.415, z, 0.764, 0.041, 0.049)
        jets(a + pi / 4, 1.413, 1.048)
    part("Ascent cabin", 2.703)
    band(ink, 0.103, 1, 0.206, 8)
    turn("Cab", silver, [(0.156, 1), (0.759, 1.099), (1.494, 0.826), (1.752, 0.468)], 8, 0.034)
    for a in (pi / 2, -pi / 2, pi):
        box(white, a, 0.886, 0.867, 0.821, 0.414, 1.123, 0.093)
        window(a, 1.101, 1.04, 0.608, 0.388, ink)
    for s in (-1, 1):
        window(0.424 * s, 0.921, 1.092, 0.632, 0.608, ink, -0.329)
        rod(white, Vector((s * 0.68, 0, 1.389)), Vector((s * 1.1, 0, 2.182)), 0.034)
        band(orange, 2.172, 0.077, 0.154).location.x = s * 1.1
    box(ink, 0, 1.054, 0.449, 0.744, 0.198, 0.744, 0.061)
    box(white, 0, 1.168, 0.449, 0.636, 0.053, 0.613, 0.023)
    box(orange, 0, 1.21, 0.401, 0.327, 0.051, 0.076)
    for s in (-1, 1):
        rod(alloy, Vector((s * 0.227, -1.473, -0.198)), Vector((s * 0.227, -1.74, -2.222)), 0.034)
    for j in range(9):
        box(white, 0, 1.482 + j * 0.031, -0.251 - j * 0.235, 0.494, 0.063, 0.049)
    box(steel, 0, 1.316, -0.09, 0.61, 0.458, 0.117)
    socket(1.753, 1)


def summit():
    h = drive(6)
    part("Insulated core", h)
    hull(6, 5.46)
    for a in (-pi / 2, pi / 2):
        part("Strap-on", 0.11)
        p.root.location = radial(a, 1.517, 0.11)
        nozzle(0, 0, 0.393, 0.555, carbon)
        turn("Casing", white, [(0.492, 0.402), (0.683, 0.489), (4.519, 0.489), (5.422, 0.098)])
        for z in (0.724, 1.415, 3.249, 4.421):
            band(ink, z, 0.493, 0.053)
        band(orange, 4.237, 0.498, 0.237)
        for z in (1.69, 4.464):
            box(steel, a + pi, 0.502, z, 0.35, 0.303, 0.243)
    part("Upper stage", h + 5.46)
    turn("Interstage", ink, [(0, 1), (0.655, 0.724)])
    band(white, 1.131, 0.724, 0.957)
    for a in angles(12):
        box(white, a, 0.852, 0.336, 0.063, 0.085, 0.617).rotation_euler.x = -0.395
    part("Payload fairing", h + 7.068)
    turn(
        "Split shell",
        white,
        [(0, 0.726), (0.396, 0.929), (1.842, 0.929), (2.405, 0.813), (3.16, 0.367), (3.412, 0.096)],
    )
    band(orange, 0.523, 0.936, 0.176)
    for a in angles(2):
        box(silver, a, 0.928, 1.237, 0.037, 0.041, 1.229)
        for j in range(4):
            box(ink, a, 0.949, 0.876 + j * 0.21, 0.095, 0.029, 0.066)


vehicles = [
    ("D2", kestrel, 0.625, 5.2, 3.72, -16),
    ("F2", skimmer, 0.625, 5.23, 4.39, -24),
    ("G2", argent, 1, 5.22, 7.61, -17),
    ("H2", crater, 1, 4.98, 5.16, -18),
    ("J2", summit, 1.625, 11.78, 6.87, -13),
]
groups = []
for idx, (code, build, r, height, width, yaw) in enumerate(vehicles):
    p.group = bpy.data.collections.new(code + " " + build.__name__.title())
    groups.append(p.group)
    scene.collection.children.link(p.group)
    p.x = 0
    build()
    for obj in p.group.objects:
        if not obj.parent:
            obj.scale = (r,) * 3
            obj.location *= r
            obj.location.x += idx * 10
            obj.rotation_euler.z = 0

scene.world = bpy.data.worlds.new("Studio")
scene.world.color = (0.036, 0.058, 0.093)
scene.render.engine = "CYCLES"
scene.cycles.samples = 6
scene.cycles.use_denoising = True
camera = bpy.data.cameras.new("Study")
scene.camera = bpy.data.objects.new("Study", camera)
scene.collection.objects.link(scene.camera)
camera.type = "ORTHO"
lights = []
for pos, power, size, color in [
    ((-5, -5, 8), 1130, 4, (1, 0.92, 0.81)),
    ((5, -3, 4), 610, 3, (0.67, 0.82, 1)),
    ((0, -5, 0), 260, 5, (0.76, 0.86, 1)),
    ((1, 4, 7), 1260, 4, (0.77, 0.89, 1)),
]:
    data = bpy.data.lights.new("Panel", "AREA")
    data.color = color
    o = bpy.data.objects.new("Panel", data)
    scene.collection.objects.link(o)
    lights.append((o, Vector(pos), power, size))


def render(idx, rear):
    code, _, r, h, w, yaw = vehicles[idx]
    center = Vector((idx * 10, 0, 0))
    target = center + Vector((0, 0, h * r * 0.5 - (0.39 if code == "H2" else 0)))
    for collection in groups:
        collection.hide_render = collection != groups[idx]

    rotate = Matrix.Rotation(radians(-yaw + (155 if rear else 0)), 3, "Z")
    scale = r * h / 5
    for obj, pos, power, size in lights:
        obj.data.energy = power * scale * scale
        obj.data.size = size * scale
        obj.location = center + rotate @ pos * scale
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera.location = target + rotate @ Vector((0, -25, -8 if rear else 4)) * scale
    scene.camera.rotation_euler = (target - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
    frame = h * (1.26 if code == "H2" else 1.107)
    camera.ortho_scale = max(w, frame) * r
    scene.render.resolution_y = 1040
    scene.render.resolution_x = round(1040 * w / frame)
    scene.render.filepath = str(out / (code + ("Rear" if rear else "") + ".png"))
    if not idx and not rear:
        bpy.ops.wm.save_as_mainfile(filepath=str(out / "Orbital.blend"))
    bpy.ops.render.render(write_still=True)


for rear in (False, True):
    for idx in range(len(groups)):
        render(idx, rear)
