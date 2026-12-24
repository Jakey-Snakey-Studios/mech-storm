"""Concrete rubble for Mech Storm: shatters Poly Haven's scanned concrete road barrier (CC0) into rough chunks.
Background Blender only:  blender -b --factory-startup -P make-rubble.py -- <barrier.gltf> <out.glb>
Each chunk fills a 1 m box, so the game sets its size per copy. UVs are box mapped for the game's own concrete texture."""
import bpy, bmesh, sys, random
from mathutils import Vector, noise

assert bpy.app.background
src, out = sys.argv[sys.argv.index("--") + 1:][:2]
random.seed(7)
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=src)
dg = bpy.context.evaluated_depsgraph_get()
whole = bmesh.new()
for o in [o for o in bpy.context.scene.objects if o.type == 'MESH']:
    me = o.evaluated_get(dg).to_mesh(); me.transform(o.matrix_world); whole.from_mesh(me)
lo = Vector([min(v.co[i] for v in whole.verts) for i in range(3)]); hi = Vector([max(v.co[i] for v in whole.verts) for i in range(3)])
print("[rubble] barrier size", hi - lo, "tris", len(whole.faces), flush=True)
N = 8
long = max(range(3), key=lambda i: (hi - lo)[i])
seeds = []
for i in range(N):
    p = Vector([random.uniform(lo[k], hi[k]) for k in range(3)])
    p[long] = lo[long] + (hi - lo)[long] * (i + random.uniform(.2, .8)) / N
    seeds.append(p)
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
made = 0
for i, s in enumerate(seeds):
    bm = whole.copy()
    for j, t in enumerate(seeds):
        if i == j or not bm.verts: continue
        n = (t - s).normalized()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(s + t) / 2, plane_no=n, clear_outer=True)
    if len(bm.verts) < 8: print("[rubble] empty cell", i, flush=True); continue
    pts = [v.co.copy() for v in bm.verts]; bm.free()
    c = bmesh.new()
    for p in pts: c.verts.new(p)
    r = bmesh.ops.convex_hull(c, input=c.verts[:])
    bmesh.ops.delete(c, geom=[g for g in set(r["geom_interior"] + r["geom_unused"]) if isinstance(g, bmesh.types.BMVert)], context='VERTS')
    a = Vector([min(v.co[k] for v in c.verts) for k in range(3)]); b = Vector([max(v.co[k] for v in c.verts) for k in range(3)])
    for v in c.verts: v.co = Vector([(v.co[k] - (a[k] + b[k]) / 2) / max(1e-4, b[k] - a[k]) for k in range(3)])
    bmesh.ops.remove_doubles(c, verts=c.verts[:], dist=.09)
    bmesh.ops.triangulate(c, faces=c.faces[:])
    bmesh.ops.subdivide_edges(c, edges=c.edges[:], cuts=1, use_grid_fill=True)
    bmesh.ops.triangulate(c, faces=c.faces[:])
    for v in c.verts: v.co += noise.noise_vector(v.co * 3.1 + Vector((i * 9.7, 0, 0))) * .085      # broken faces are never flat
    bmesh.ops.recalc_face_normals(c, faces=c.faces[:])
    me = bpy.data.meshes.new(f"chunk{i}"); c.to_mesh(me); c.free()
    o = bpy.data.objects.new(f"chunk{i}", me); bpy.context.scene.collection.objects.link(o)
    if len(me.polygons) > 90:
        m = o.modifiers.new("d", 'DECIMATE'); m.ratio = 90 / len(me.polygons)
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier="d"); o.select_set(False)
    uv = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        p.use_smooth = False
        ax = max(range(3), key=lambda k: abs(p.normal[k])); u, w = [k for k in range(3) if k != ax]
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = (co[u] + .5, co[w] + .5)
    print("[rubble]", o.name, len(me.polygons), "tris", flush=True); made += 1
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='NONE')
print("[rubble] DONE", made, flush=True)
