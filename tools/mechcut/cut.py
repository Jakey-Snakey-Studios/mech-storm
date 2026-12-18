import bpy,bmesh,sys,time,numpy as np
from mathutils import Vector
src,dst,ratio=sys.argv[1],sys.argv[2],float(sys.argv[3])
bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.data.objects if o.type=='MESH'][0];bpy.context.view_layer.objects.active=o;o.select_set(True)
t=time.time();bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(o.data);bm.free();print('weld',round(time.time()-t),len(o.data.vertices))
if ratio<1:
  m=o.modifiers.new('d','DECIMATE');m.ratio=ratio;m.use_collapse_triangulate=True;t=time.time();bpy.ops.object.modifier_apply(modifier='d');print('decimate',round(time.time()-t),len(o.data.polygons))
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
import mathutils
mz=min(v.co.z for v in o.data.vertices);o.data.transform(mathutils.Matrix.Translation((0,0,-mz)));print('ground shift',round(-mz,4))
# glTF coords G=(x, z, -y) of blender (x,y,z)
def G(v): return (v.x,v.z,-v.y)
def B(g): return Vector((g[0],-g[2],g[1]))
J={'pelvis':(0,0.08,-0.12),'torso':(0,0.22,-0.12),'thighL':(0.36,0.08,-0.12),'thighR':(-0.36,0.08,-0.12),
   'shinL':(0.38,-0.19,-0.06),'shinR':(-0.38,-0.19,-0.06),'footL':(0.45,-0.67,-0.08),'footR':(-0.45,-0.67,-0.08),
   'armL':(0.6,0.47,-0.15),'armR':(-0.6,0.47,-0.15)}
J={k:(v[0],v[1]-mz,v[2]) for k,v in J.items()}
def part(c):
  c=(c[0],c[1]+mz,c[2])
  x,y,z=c;ax=abs(x);s='L' if x>0 else 'R'
  if ax>0.565 and -0.17<y<0.42: return 'arm'+s
  if y>=0.22 or (ax>0.5 and y>-0.17 and y>0.02): return 'torso'
  if y>=0.02 or (ax<0.215 and y>=-0.2): return 'pelvis'
  if y>=-0.2: return 'thigh'+s
  if y>=-0.68: return 'shin'+s
  return 'foot'+s
bm=bmesh.new();bm.from_mesh(o.data)
def cut(co,no):
  g=bm.verts[:]+bm.edges[:]+bm.faces[:];bmesh.ops.bisect_plane(bm,geom=g,dist=1e-6,plane_co=B(co),plane_no=B(no)-B((0,0,0)))
for y in (0.42,0.22,0.02,-0.17,-0.2,-0.68): cut((0,y-mz,0),(0,1,0))
for x in (0.565,-0.565,0.5,-0.5,0.215,-0.215): cut((x,0,0),(1,0,0))
bm.to_mesh(o.data);bm.free();print('after bisect',len(o.data.polygons))
me=o.data;names=list(J)
lab=np.array([names.index(part(G(p.center))) for p in me.polygons])
print({n:int((lab==i).sum()) for i,n in enumerate(names)})
for i,n in enumerate(names):
  ob=o.copy();ob.data=o.data.copy();bpy.context.collection.objects.link(ob);ob.name=n;ob.data.name=n
  bm=bmesh.new();bm.from_mesh(ob.data);bm.faces.ensure_lookup_table()
  bmesh.ops.delete(bm,geom=[f for f in bm.faces if lab[f.index]!=i],context='FACES');bm.to_mesh(ob.data);bm.free()
  piv=B(J[n]);ob.data.transform(__import__('mathutils').Matrix.Translation(-piv));ob.location=piv
bpy.data.objects.remove(o)
for n in ('armL','armR'):
  a=bpy.data.objects[n];t=bpy.data.objects['torso'];a.parent=t;a.matrix_parent_inverse.identity();a.location=B(J[n])-B(J['torso'])
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',export_image_format='AUTO',export_yup=True)
print('done')
