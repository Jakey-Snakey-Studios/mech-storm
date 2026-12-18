# Config-driven mech cutter: ground-based glTF coords (x right, y up, z forward). See tools/mechcut/README.md.
import bpy,bmesh,sys,json,time,numpy as np,mathutils
from mathutils import Vector,Matrix
src,dst,cfgf,name=sys.argv[1],sys.argv[2],sys.argv[3],sys.argv[4]
C=json.load(open(cfgf))[name]
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.data.objects if o.type=='MESH'][0];bpy.context.view_layer.objects.active=o;o.select_set(True)
bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(o.data);bm.free()
n0=len(o.data.polygons);r=C['tris']/n0
m=o.modifiers.new('d','DECIMATE');m.ratio=r;m.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier='d')
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
mz=min(v.co.z for v in o.data.vertices);o.data.transform(Matrix.Translation((0,0,-mz)))
def G(v): return (v.x,v.z,-v.y)
def B(g): return Vector((g[0],-g[2],g[1]))
bm=bmesh.new();bm.from_mesh(o.data)
def cut(co,no):
  g=bm.verts[:]+bm.edges[:]+bm.faces[:];bmesh.ops.bisect_plane(bm,geom=g,dist=1e-6,plane_co=B(co),plane_no=B(no))
for y in (C['arm_y1'],C['torso_y'],C['leg_top'],C['arm_y0'],C['knee_y'],C['ankle_y']): cut((0,y,0),(0,1,0))
for x in (C['arm_x'],C['side_x'],C['crotch_x']): cut((x,0,0),(1,0,0));cut((-x,0,0),(1,0,0))
bm.to_mesh(o.data);bm.free()
J={}
for k in ('pelvis','torso'): J[k]=C[k]
for s,sg in (('L',1),('R',-1)):
  for k in ('thigh','shin','foot','arm'): p=C[k];J[k+s]=(sg*p[0],p[1],p[2])
def part(c):
  x,y,z=c;ax=abs(x);s='L' if x>0 else 'R'
  if ax>C['arm_x'] and C['arm_y0']<y<C['arm_y1']: return 'arm'+s
  if y>=C['torso_y'] or (ax>C['side_x'] and y>C['leg_top']): return 'torso'
  if y>=C['leg_top'] or (ax<C['crotch_x'] and y>=C['knee_y']): return 'pelvis'
  if y>=C['knee_y']: return 'thigh'+s
  if y>=C['ankle_y']: return 'shin'+s
  return 'foot'+s
names=list(J);lab=np.array([names.index(part(G(p.center))) for p in o.data.polygons])
print(name,'raw',n0,'ratio',round(r,4),{n:int((lab==i).sum()) for i,n in enumerate(names)})
for i,n in enumerate(names):
  ob=o.copy();ob.data=o.data.copy();bpy.context.collection.objects.link(ob);ob.name=n+'_mesh';ob.data.name=n
  bm=bmesh.new();bm.from_mesh(ob.data);bm.faces.ensure_lookup_table()
  bmesh.ops.delete(bm,geom=[f for f in bm.faces if lab[f.index]!=i],context='FACES');bm.to_mesh(ob.data);bm.free()
  piv=B(J[n]);ob.data.transform(Matrix.Translation(-piv))
  e=bpy.data.objects.new(n,None);bpy.context.collection.objects.link(e);e.location=piv;ob.parent=e;ob.matrix_parent_inverse.identity();ob.location=(0,0,0)
bpy.data.objects.remove(o)
for n in ('armL','armR'):
  a=bpy.data.objects[n];t=bpy.data.objects['torso'];a.parent=t;a.matrix_parent_inverse.identity();a.location=B(J[n])-B(J['torso'])
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',export_image_format='AUTO',export_yup=True)
