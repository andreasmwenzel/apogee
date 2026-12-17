"""Build the Surveyor scene and verify the animated GLB export. See art/README.md."""

import bpy as b
import math as m
from pathlib import Path
from mathutils import Vector

out = Path(__file__).resolve().parents[2] / "dist" / "concepts"
out.mkdir(parents=True, exist_ok=True)
b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
s.frame_start = 1
s.frame_end = 97
s.render.fps = 24


def material(label, color, metal, rough):
    mat = b.data.materials.new(label)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (
        *[pow(int(color[i : i + 2], 16) / 255, 2.2) for i in (0, 2, 4)],
        1,
    )
    bs.inputs["Metallic"].default_value = metal
    bs.inputs["Roughness"].default_value = rough
    return mat


white = material("Ivory", "f5f1e5", 0.18, 0.32)
black = material("Graphite", "192336", 0.5, 0.28)
steel = material("Titanium", "a1afbd", 0.72, 0.25)
gold = material("Foil", "f6b04e", 0.68, 0.3)
primary = material("paint.primary", "d5dce5", 0.18, 0.32)
dark = material("paint.dark", "394657", 0.5, 0.28)
illuminated = material("paint.illuminated", "ffffff", 0.1, 0.32)
lamp = illuminated.node_tree.nodes.get("Principled BSDF")
lamp.inputs["Emission Color"].default_value = (1, 1, 1, 1)
lamp.inputs["Emission Strength"].default_value = 1
blue = material("Cells", "203775", 0.46, 0.26)
glass = material("Glass", "143250", 0.48, 0.15)


def group(name, pos, parent=None):
    obj = b.data.objects.new(name, None)
    s.collection.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    obj.empty_display_size = 0.09
    return obj


def finish(parent, pos, mat, r, rot):
    o = b.context.object
    o.parent = parent
    o.location = pos
    o.rotation_euler = rot
    o.data.materials.append(mat)
    if r:
        bevel = o.modifiers.new("Machined edges", "BEVEL")
        bevel.width = r
        bevel.segments = 3
        bevel.harden_normals = True
        o.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return o


def box(parent, pos, dims, mat, r=0, rot=(0, 0, 0)):
    b.ops.mesh.primitive_cube_add(size=1)
    o = b.context.object
    for v in o.data.vertices:
        v.co = [v.co[i] * dims[i] for i in range(3)]
    return finish(parent, pos, mat, r, rot)


def drum(parent, pos, r, h, mat, top=None, n=64, edge=0.012, rot=(0, 0, 0)):
    b.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=top if top is not None else r, depth=h)
    obj = finish(parent, pos, mat, edge, rot)
    for p in obj.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    return obj


root = group("Apogee • Surveyor", (0, 0, 0))
for z, r, h, mat, top in [
    (-1.04, 0.52, 0.13, black, 0.60),
    (-0.93, 0.64, 0.09, steel, None),
    (-0.84, 0.69, 0.1, black, None),
    (-0.72, 0.68, 0.14, gold, None),
    (-0.25, 0.67, 0.8, white, None),
    (0.18, 0.685, 0.08, dark, None),
    (0.29, 0.72, 0.14, primary, None),
    (0.55, 0.70, 0.39, white, 0.585),
    (0.84, 0.584, 0.19, glass, 0.52),
    (1.04, 0.518, 0.225, white, 0.39),
    (1.19, 0.385, 0.08, black, None),
    (1.25, 0.31, 0.06, steel, None),
    (1.29, 0.245, 0.045, black, None),
]:
    drum(root, (0, 0, z), r, h, mat, top)
for i in range(24):
    a = i * m.pi / 12

    def around(rad, z):
        return (rad * m.sin(a), -rad * m.cos(a), z)

    box(root, around(0.694, -0.835), (0.065, 0.025, 0.075), steel, 0.006, (0, 0, a))
    if i % 3 == 0:
        box(root, around(0.548, 0.84), (0.042, 0.033, 0.20), white, 0.008, (-0.315, 0, a))
    if i % 6 == 3:
        box(root, around(0.665, -0.24), (0.185, 0.105, 0.58), steel, 0.025, (0, 0, a))
        box(root, around(0.721, -0.24), (0.132, 0.018, 0.465), black, 0.008, (0, 0, a))
        for j in range(6):
            strip = illuminated if j == 5 else gold
            box(root, around(0.733, -0.41 + j * 0.067), (0.116, 0.018, 0.015), strip, 0.004, (0, 0, a))
for rad, y, mat in [
    (0.215, -0.669, black),
    (0.19, -0.693, steel),
    (0.158, -0.71, glass),
    (0.103, -0.732, black),
]:
    drum(root, (0, y, -0.23), rad, 0.04, mat, rot=(m.pi / 2, 0, 0))
for side in ("Port", "Starboard"):
    hub = group(side, (0, 0, 0), root)
    hub.rotation_euler.z = m.pi if side == "Port" else 0
    box(hub, (0.81, 0, 0), (0.43, 0.17, 0.18), black, 0.025)
    box(hub, (0.77, 0, 0), (0.15, 0.22, 0.23), gold, 0.02)
    parent = hub
    for j in range(3):
        hinge = group(side + str(j), (1 if j == 0 else 1.14, 0, 0), parent)
        for f, angle in [(1, 82), (13, 82), (74, 3), (84, 0), (97, 0)]:
            hinge.rotation_euler.z = m.radians(angle * [1, -2, 2][j])
            hinge.keyframe_insert(data_path="rotation_euler", frame=f)
        box(hinge, (0.57, 0, 0), (1.09, 0.058, 1.62), steel, 0.015)
        for sign in (-1, 1):
            drum(hinge, (0, 0, 0.655 * sign), 0.047, 0.27, gold, n=16, edge=0.005)
            box(hinge, (0.57, 0, 0.795 * sign), (1.095, 0.075, 0.034), black, 0.005)
            box(hinge, (0.57, 0.032 * sign, 0), (1.038, 0.015, 1.528), blue, 0.006)
            for i in range(1, 8):
                box(hinge, (0.051 + i * 0.12975, 0.041 * sign, 0), (0.006, 0.004, 1.523), steel)
            for i in range(1, 12):
                box(
                    hinge,
                    (0.57, 0.041 * sign, -0.764 + i * 1.528 / 12),
                    (1.035, 0.004, 0.007),
                    gold if i == 6 else steel,
                )
        parent = hinge
    group(side + " tip", (1.14, 0, 0), parent)
# Join only the rigid pieces of each link so the six hinges stay independent.
for empty in [obj for obj in s.objects if obj.type == "EMPTY"]:
    parts = [ob for ob in empty.children if ob.type == "MESH"]
    if not parts:
        continue
    b.ops.object.select_all(action="DESELECT")
    for ob in parts:
        ob.select_set(True)
    b.context.view_layer.objects.active = parts[0]
    b.ops.object.convert(target="MESH")
    b.ops.object.join()
    b.context.object.name = empty.name + " • hardware"


def pose():
    return [
        b.data.objects[side + "2"].matrix_world @ Vector((1.14, 0, 0)) for side in ("Port", "Starboard")
    ]


def trace():
    frames = []
    for frame in (1, 24, 49, 74, 97):
        s.frame_set(frame)
        frames.append(pose())
    return frames


reference = trace()
s.frame_set(1)
b.ops.export_scene.gltf(
    filepath=str(out / "Surveyor.glb"),
    export_format="GLB",
    export_animations=True,
    export_animation_mode="SCENE",
    export_anim_scene_split_object=False,
    export_force_sampling=True,
    export_optimize_animation_size=True,
)
s.world = b.data.worlds.new("Orbit")
s.world.color = (0.09, 0.14, 0.24)


def aim(obj, loc):
    obj.location = loc
    obj.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def light(loc, power, color, size):
    b.ops.object.light_add(type="AREA")
    ob = b.context.object
    aim(ob, loc)
    ob.data.energy = power
    ob.data.color = color
    ob.data.shape = "DISK"
    ob.data.size = size


light((4, -5, 6), 1150, (1, 0.83, 0.64), 4)
light((-4, -3, 1), 470, (0.42, 0.65, 1), 5)
light((-3, 3, 3), 1450, (1, 0.61, 0.27), 3)
b.ops.object.camera_add()
cam = s.camera = b.context.object
aim(cam, (4, -15, 5.5))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 9.9
s.render.engine = "CYCLES"
s.cycles.samples = 5
s.cycles.use_denoising = True
s.render.resolution_x = 960
s.render.resolution_y = 420
s.render.resolution_percentage = 100
s.render.film_transparent = True
s.frame_set(97)
b.ops.wm.save_as_mainfile(filepath=str(out / "Surveyor.blend"))
b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
b.ops.import_scene.gltf(filepath=str(out / "Surveyor.glb"))
assert {"paint.primary", "paint.dark", "paint.illuminated"} <= set(b.data.materials.keys())
compare = trace()
err = max((a - bb).length for pair, other in zip(reference, compare) for a, bb in zip(pair, other))
print("Array position errors, max", err, "stowed and extended", compare[0], compare[-1], flush=True)
assert err < 0.0001 and compare[-1][1].x > 4.4 and compare[0][1].x < 1.6
