"""Compact, paintable Three.js parts in local coordinates."""
import json
import zlib
from math import pi

import bpy
from mathutils import Matrix
import parts


def game_asset(root, objects):
    """Share repeated local meshes, retaining split normals and each part's finish."""
    shapes = {}
    finishes = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for source in objects:
        if source.type not in {"MESH", "FONT"}:
            continue
        if "profile" in source:
            profile = tuple(tuple(round(v, 6) for v in point) for point in source["profile"])
            shape = shapes.setdefault((profile, source["segments"]), len(shapes))
        else:
            obj = source.evaluated_get(deps)
            data = obj.to_mesh()
            vertices = {}
            indices = []
            for triangle in data.loop_triangles:
                for loop in triangle.loops:
                    co = data.vertices[data.loops[loop].vertex_index].co
                    normal = data.corner_normals[loop].vector
                    vertex = tuple(round(x, 4) for x in co) + tuple(round(x, 3) for x in normal)
                    indices.append(vertices.setdefault(vertex, len(vertices)))
            obj.to_mesh_clear()
            shape = shapes.setdefault((tuple(vertices), tuple(indices)), len(shapes))
        m = source.active_material
        finish = finishes.setdefault(
            m.name,
            {
                "color": [round(c, 6) for c in m.diffuse_color[:3]],
                "metalness": round(m.metallic, 3),
                "roughness": round(m.roughness, 3),
                "emission": m.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value
                if m == parts.light
                else 0,
                "copies": [],
            },
        )
        # Three.js reads column-major matrices. Rotate Blender Z-up to game Y-up.
        matrix = Matrix.Rotation(-pi / 2, 4, "X") @ root.matrix_world.inverted() @ source.matrix_world
        finish["copies"].append([shape, [round(v, 6) for col in matrix.col for v in col]])
    return {"shapes": list(shapes), "finishes": finishes}


def compress(value):
    return zlib.compress(json.dumps(value, separators=(",", ":")).encode(), 9)
