# SPDX-License-Identifier: Apache-2.0
"""Run only from Blender in background, with factory settings. No project files are saved."""
import bpy
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if not bpy.app.background or "--factory-startup" not in sys.argv:
    raise RuntimeError("Use --background --factory-startup with an empty session")
args = sys.argv[sys.argv.index("--")+1:]
if len(args) != 1:
    raise RuntimeError("Expected a new scratch directory after --")
dest = Path(args[0]).resolve()
dest.mkdir(parents=True, exist_ok=False)
bpy.ops.wm.read_factory_settings(use_empty=True)
result = bpy.ops.import_scene.gltf(filepath=str(ROOT / "examples" / "mirrors.gltf"))
assert "FINISHED" in result
bpy.context.view_layer.update()

# Blender resolves parent transforms independently from the JavaScript planner.
rows = []
for obj in sorted((o for o in bpy.context.scene.objects if o.type == "MESH"),
                  key=lambda o: o.matrix_world.translation.x):
    m = obj.data
    m.calc_loop_triangles()
    m.calc_tangents()
    world = obj.matrix_world.to_3x3()
    expected = -1 if world.determinant() < 0 else 1
    normal_matrix = world.inverted().transposed()
    triangles = len(m.loop_triangles)
    back, wrong_bitangent, repaired = 0, 0, 0
    for tri in m.loop_triangles:
        a, b, c = [world @ m.vertices[i].co for i in tri.vertices]
        face = (b-a).cross(c-a).normalized()
        corner = m.loops[tri.loops[0]]
        n = (normal_matrix @ corner.normal).normalized()
        t = (world @ corner.tangent).normalized()
        b_ref = (world @ corner.bitangent).normalized()
        uncorrected = n.cross(t)*corner.bitangent_sign
        back += int(face.dot(n) < 0)
        wrong_bitangent += int(uncorrected.dot(b_ref) < 0)
        repaired += int((face*expected).dot(n) > .999 and
                        (uncorrected*expected).dot(b_ref) > .999)
    assert triangles == 5 and repaired == triangles
    assert back == wrong_bitangent == (5 if expected < 0 else 0)
    rows.append(dict(x=round(obj.matrix_world.translation.x, 2), worldSign=expected,
                     triangles=triangles, reversedBefore=back,
                     wrongBitangentsBefore=wrong_bitangent, alignedAfter=repaired))
assert [r["worldSign"] for r in rows] == [1,-1,1]
# Construct a separate nested TRS case. World axes shear under unequal parent scale.
shared = next(o.data for o in bpy.context.scene.objects if o.type == "MESH")
holder = bpy.data.objects.new("ScaledReflectedParent", None)
bpy.context.collection.objects.link(holder)
holder.scale = (-2.0, .55, 1.32)
holder.location = (0,0,3)
holder.rotation_euler[2] = math.radians(17)
child = bpy.data.objects.new("TurnedChild", shared)
bpy.context.collection.objects.link(child)
child.parent = holder
child.rotation_euler[1] = math.radians(32)
bpy.context.view_layer.update()
assert child.matrix_world.to_3x3().determinant() < 0
path = dest / "blender-export.glb"
result = bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB",
                                  export_yup=True, export_normals=True, export_tangents=True,
                                  export_animations=False, export_skins=False)
assert "FINISHED" in result and path.is_file()
summary = dict(blender=bpy.app.version_string, original=rows, extraInstance="TurnedChild",
               expectedAfterExport={"instances":4, "keep":2, "reverse":2, "hold":0})
(dest / "blender-reference.json").write_text(json.dumps(summary, indent=2)+"\n", "utf-8")
print(json.dumps(summary))
