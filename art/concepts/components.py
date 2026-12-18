"""Standalone parts from the Kestrel, Argent and Summit studies."""

import base64
import json
import sys
import zlib
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).parent))
import parts as p
from parts import (
    angles,
    band,
    box,
    copper,
    glass,
    ink,
    light,
    mesh,
    orange,
    radial,
    ring,
    rust,
    scene,
    silver,
    steel,
    turn,
    white,
)

out = p.out / "components"
out.mkdir(exist_ok=True)
black = p.finish("Carbon", "181c24", 0.16, 0.47)
ceramic = p.finish("Ceramic", "d5d9da", 0.21, 0.4)
gold = p.finish("Brass", "ddac62", 0.74)
p.x = 0


def marker(name, location, axis=(0, 0, 1)):
    o = bpy.data.objects.new(name, None)
    p.group.objects.link(o)
    o.parent = p.root
    o.location = location
    o.rotation_euler = Vector(axis).to_track_quat("Z", "Y").to_euler()
    o.empty_display_size = 0.05
    o.empty_display_type = "ARROWS"


def pin(mat, place, direction, r, h, n=8):
    obj = band(mat, 0, r, h, n, 0)
    obj.location = place
    obj.rotation_euler = Vector(direction).to_track_quat("Z", "Y").to_euler()


def bolt_circle(n, r, z, sz):
    for a in angles(n):
        pin(steel, radial(a, r, z), (0, 0, 1), sz, 0.009, 6)


def pane(a, mat, z, r, w, h, d, slope=-0.32):
    # Broad lower edge and clipped corners follow the taper of the pressure shell.
    outline = [
        (-0.42, -0.5),
        (0.42, -0.5),
        (0.5, -0.4),
        (0.38, 0.39),
        (0.28, 0.5),
        (-0.28, 0.5),
        (-0.38, 0.39),
        (-0.5, -0.4),
    ]
    verts = [(x * w, y * d, t * h) for y in (-0.5, 0.5) for x, t in outline]
    faces = [tuple(range(8)), tuple(reversed(range(8, 16)))]
    faces.extend((i, i + 8, (i + 1) % 8 + 8, (i + 1) % 8) for i in range(8))
    obj = mesh("Hatch", verts, faces, mat, 0.006)
    obj.location = radial(a, r, z)
    obj.rotation_euler = (slope, 0, a)


def kestrel():
    marker("StackBase", (0, 0, 0), (0, 0, -1))
    marker("ParachuteSeat", (0, 0, 1.32))
    turn(
        "Aft flange", black, [(0.021, 0.536), (0.027, 0.595), (0.062, 0.625), (0.152, 0.625), (0.188, 0.603)]
    )
    ring(silver, 0.016, 0.412, 0.512, 0.016)
    band(steel, 0.02, 0.381, 0.018)
    ring(ink, 0.011, 0.19, 0.321, 0.016)
    bolt_circle(12, 0.464, 0.0045, 0.016)
    bolt_circle(8, 0.258, 0.005, 0.012)
    band(orange, 0.138, 0.629, 0.063, 64, 0.004)
    band(rust, 0.092, 0.627, 0.023, 64, 0.003)
    turn("Pressure shell", ink, [(0.154, 0.611), (0.964, 0.339), (1.025, 0.327)])
    for a in angles(48):
        if min(abs((a - b + pi) % (2 * pi) - pi) for b in (-0.447, 0.447, pi)) < 0.34:
            continue
        box(steel, a, 0.48, 0.556, 0.017, 0.017, 0.791, 0.003).rotation_euler.x = -0.324
    for a in (-0.447, 0.447, pi):
        pane(a, black, 0.569, 0.479, 0.424, 0.699, 0.044)
        pane(a, silver, 0.572, 0.502, 0.384, 0.655, 0.027)
        pane(a, ink, 0.574, 0.515, 0.351, 0.621, 0.023)
        pane(a, ceramic, 0.645, 0.508, 0.294, 0.369, 0.028)
        pane(a, black, 0.647, 0.522, 0.266, 0.337, 0.019)
        pane(a, glass, 0.648, 0.534, 0.234, 0.296, 0.013)
        for dz in (0.29, 0.347):
            box(steel, a, 0.617 - (dz - 0.29) * 0.33, dz, 0.192, 0.02, 0.019, 0.003).rotation_euler.x = -0.32
        box(orange, a, 0.579, 0.422, 0.085, 0.023, 0.02, 0.003).rotation_euler.x = -0.32
        for s in (-1, 1):
            for z in (0.317, 0.528, 0.786):
                pin(
                    silver,
                    radial(a, 0.533 - (z - 0.57) * 0.331, z)
                    + radial(a + pi / 2, s * (0.157 - (z - 0.317) * 0.084), 0),
                    radial(a, 1, 0.33),
                    0.009,
                    0.009,
                )
    for a in (pi / 2, -pi / 2):
        box(rust, a, 0.479, 0.583, 0.117, 0.046, 0.698, 0.011).rotation_euler.x = -0.324
        for j in range(4):
            box(
                light if j == 3 else silver,
                a,
                0.536 - 0.017 * j,
                0.473 + 0.052 * j,
                0.074,
                0.036,
                0.024,
                0.003,
            ).rotation_euler.x = -0.324
    band(steel, 0.979, 0.349, 0.041, 64, 0.004)
    band(white, 1.062, 0.341, 0.14)
    for a in angles(12):
        for mat, r, d in [(steel, 0.038, 0.342), (black, 0.027, 0.349)]:
            pin(mat, radial(a, d, 1.06), radial(a, 1, 0), r, 0.012, 12)
    band(black, 1.186, 0.302, 0.118)
    for a in angles(24):
        box(steel, a, 0.301, 1.183, 0.026, 0.016, 0.093, 0.003)
    band(orange, 1.247, 0.309, 0.034, 48, 0.004)
    band(steel, 1.278, 0.278, 0.06, 48, 0.006)
    ring(silver, 1.306, 0.186, 0.258, 0.014)
    band(black, 1.31, 0.17, 0.009, 48, 0)
    bolt_circle(8, 0.216, 1.3155, 0.012)


def argent():
    marker("HullPad", (0, 0, 0), (0, 1, 0))
    for mat, y, w, d, h, b in [
        (ink, 0.013, 0.324, 0.022, 0.286, 0.012),
        (silver, 0.029, 0.305, 0.02, 0.271, 0.009),
        (rust, 0.055, 0.248, 0.044, 0.217, 0.013),
        (white, 0.112, 0.214, 0.117, 0.198, 0.024),
        (ink, 0.177, 0.189, 0.028, 0.173, 0.013),
        (orange, 0.199, 0.178, 0.024, 0.164, 0.011),
        (white, 0.213, 0.149, 0.021, 0.139, 0.009),
    ]:
        box(mat, 0, y, 0, w, d, h, b)
    for s in (-1, 1):
        for t in (-1, 1):
            pin(silver, (s * 0.129, -0.0015, t * 0.108), (0, 1, 0), 0.015, 0.003, 8)
            pin(steel, (s * 0.129, -0.041, t * 0.108), (0, 1, 0), 0.013, 0.014, 6)
            pin(black, (s * 0.129, -0.048, t * 0.108), (0, 1, 0), 0.006, 0.003, 6)
    box(steel, 0, 0.004, 0, 0.193, 0.008, 0.142, 0.003)
    box(ink, 0, 0.225, 0, 0.107, 0.006, 0.074, 0.003)
    for j in range(4):
        box(light if j < 2 else steel, 0, 0.229, 0, 0.013, 0.004, 0.042, 0.001).location.x = (j - 1.5) * 0.022
    for name, v in zip(
        ("Right", "Up", "Left", "Down"), [(1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1)], strict=True
    ):
        axis = Vector(v)
        origin = Vector((0, -0.118, 0)) + axis * 0.091

        def place(obj, origin=origin, axis=axis):
            obj.location = origin + axis * obj.location.z
            obj.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()

        place(band(steel, 0.023, 0.055, 0.046, 24, 0.004))
        place(band(copper, 0.049, 0.044, 0.018, 24, 0.002))
        place(band(black, 0.067, 0.032, 0.026, 24, 0.003))
        place(
            turn(
                "Expansion cone",
                ink,
                [(0.07, 0.018), (0.139, 0.055), (0.139, 0.063), (0.112, 0.056), (0.067, 0.027)],
                32,
            )
        )
        place(ring(silver, 0.137, 0.056, 0.064, 0.006, 32))
        place(ring(gold, 0.087, 0.034, 0.041, 0.006, 24))
        marker("Exhaust" + name, origin + axis * 0.139, axis)


def summit():
    marker("StackBase", (0, 0, 0), (0, 0, -1))
    marker("StackTop", (0, 0, 0.384))
    ring(black, 0.192, 1.438, 1.524, 0.336, 96)
    for s in (-1, 1):
        z = 0.192 + s * 0.139
        ring(white, z, 1.414, 1.625, 0.083, 96)
        ring(silver, z + s * 0.043, 1.458, 1.569, 0.009, 96)
        bolt_circle(32, 1.517, z + s * 0.0485, 0.024)
        ring(steel, z - s * 0.058, 1.429, 1.584, 0.035, 96)
    for a in angles(16):
        box(rust, a, 1.539, 0.192, 0.318, 0.13, 0.142, 0.015)
        box(orange, a, 1.612, 0.192, 0.256, 0.047, 0.133, 0.012)
        box(ink, a, 1.642, 0.192, 0.095, 0.026, 0.099, 0.009)
        pin(silver, radial(a, 1.661, 0.192), radial(a, 1, 0), 0.034, 0.017, 6)
        for s in (-1, 1):
            box(steel, a + s * 0.126, 1.536, 0.192, 0.044, 0.083, 0.138, 0.006).rotation_euler.y = s * 0.43
        box(steel, a, 1.434, 0.192, 0.141, 0.032, 0.171, 0.006)
        if a in angles(4):
            box(ink, a + 0.196, 1.561, 0.192, 0.174, 0.118, 0.133, 0.013)
            box(light, a + 0.196, 1.628, 0.192, 0.111, 0.019, 0.037, 0.005)


def export(code):
    # Bake a temporary copy and merge by material for the runtime file.
    bpy.ops.object.select_all(action="DESELECT")
    deps = bpy.context.evaluated_depsgraph_get()
    copies = []
    for source in p.group.objects:
        if source.type != "MESH":
            source.select_set(True)
            continue
        data = bpy.data.meshes.new_from_object(source.evaluated_get(deps))
        obj = bpy.data.objects.new("Baked", data)
        scene.collection.objects.link(obj)
        obj.parent = p.root
        obj.matrix_local = source.matrix_local
        obj.select_set(True)
        copies.append(obj)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    joined = copies[0]
    joined.name = code + "Mesh"
    bpy.ops.export_scene.gltf(
        filepath=str(out / (code + ".glb")),
        use_selection=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    bpy.data.objects.remove(joined, do_unlink=True)


def studio(code, center, span, yaw):
    camera = bpy.data.cameras.new("Inspection")
    scene.camera = bpy.data.objects.new("Inspection", camera)
    scene.collection.objects.link(scene.camera)
    camera.type = "ORTHO"
    camera.ortho_scale = span
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.034, 0.054, 0.087)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 6
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 1100
    for pos, power, size, color in [
        ((-1, -1, 1.6), 57, 0.91, (1, 0.88, 0.75)),
        ((1, -0.45, 0.53), 31, 0.64, (0.63, 0.8, 1)),
        ((0, -1, -0.7), 17, 0.75, (0.74, 0.82, 1)),
        ((0.36, 1, 1.23), 65, 0.86, (0.76, 0.89, 1)),
    ]:
        data = bpy.data.lights.new("Softbox", "AREA")
        data.energy, data.size, data.color = power * span**2, size * span, color
        obj = bpy.data.objects.new("Softbox", data)
        scene.collection.objects.link(obj)
        obj.location = center + Vector(pos) * span
        obj.rotation_euler = (center - obj.location).to_track_quat("-Z", "Y").to_euler()
    for label, a, b in [
        ("Front", yaw, 26 if code == "Summit" else 17),
        ("Back", yaw + 159, -36),
        ("Mount", 180, 0) if code == "Argent" else ("Mount", 0, 80),
    ]:
        scene.camera.location = center + radial(radians(a), cos(radians(b)), sin(radians(b))) * span * 3
        scene.camera.rotation_euler = (center - scene.camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(out / (code + label + ".png"))
        if label == "Front":
            bpy.ops.wm.save_as_mainfile(filepath=str(out / (code + ".blend")))
        bpy.ops.render.render(write_still=True)


def game_asset():
    """Share repeated local meshes, retaining split normals and each part's finish."""
    shapes = {}
    finishes = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for source in p.group.objects:
        if source.type != "MESH":
            continue
        if "profile" in source:
            profile = tuple(tuple(round(v, 6) for v in point) for point in source["profile"])
            shape = shapes.setdefault((profile, source["segments"]), len(shapes))
        else:
            obj = source.evaluated_get(deps)
            data = obj.data
            vertices = {}
            indices = []
            for triangle in data.loop_triangles:
                for loop in triangle.loops:
                    co = data.vertices[data.loops[loop].vertex_index].co
                    normal = data.corner_normals[loop].vector
                    vertex = tuple(round(x, 4) for x in co) + tuple(round(x, 3) for x in normal)
                    indices.append(vertices.setdefault(vertex, len(vertices)))
            shape = shapes.setdefault((tuple(vertices), tuple(indices)), len(shapes))
        m = source.active_material
        finish = finishes.setdefault(
            m.name,
            {
                "color": [round(c, 6) for c in m.diffuse_color[:3]],
                "metalness": round(m.metallic, 3),
                "roughness": round(m.roughness, 3),
                "emission": m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value
                if m == light
                else 0,
                "copies": [],
            },
        )
        # Three.js reads column-major matrices. Rotate Blender Z-up to game Y-up.
        matrix = Matrix.Rotation(-pi / 2, 4, "X") @ source.matrix_local
        finish["copies"].append([shape, [round(v, 6) for col in matrix.col for v in col]])
    return {"shapes": list(shapes), "finishes": finishes}


def compress(value):
    return zlib.compress(json.dumps(value, separators=(",", ":")).encode(), 9)


assets = {}
for build, center, span, yaw in [
    (kestrel, (0, 0, 0.627), 1.59, 14),
    (argent, (0, -0.11, 0), 0.56, 33),
    (summit, (0, 0, 0.192), 3.84, 17),
]:
    for obj in list(scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    code = build.__name__.title()
    p.group = bpy.data.collections.new(code)
    scene.collection.children.link(p.group)
    p.part(code, 0)
    p.root.rotation_euler.z = 0
    build()
    for obj in p.group.objects:
        for mod in obj.modifiers:
            mod.segments = 1
            if "--game" in sys.argv and (obj.name.startswith(("Rim", "Collar")) or mod.width < 0.004):
                mod.show_viewport = False
    bpy.context.view_layer.update()
    if "--game" in sys.argv:
        assets[code] = game_asset()
    else:
        export(code)
        studio(code, Vector(center), span, yaw)

if "--game" in sys.argv:
    combined = compress(assets)
    print("Individual bytes", {k: len(compress(v)) for k, v in assets.items()}, "combined", len(combined))
    target = Path("src/render/components.json")
    target.write_text(
        json.dumps({k: base64.b64encode(compress(v)).decode() for k, v in assets.items()}, indent=2) + "\n"
    )
