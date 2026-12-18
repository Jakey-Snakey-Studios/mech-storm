# Mech Cut Pipeline

Turns a Meshy text-to-3D mech into the rigid parts `src/walker.js` drives (Raider, Striker, Elite, Warlord since 0.4.0).

## Steps
1. **Generate** in Meshy: text-to-3D preview (20 credits), then refine (10 credits). Prompt for a neutral pose facing
   forward, legs apart, arms held away from the torso, two-segment legs with forward-bending knees. Enemy texture
   prompt: black and dark charcoal armour with blood red accents and red glowing visor and vents.
2. **Measure** the joints. Plot the vertices (front view, side view of one leg, top view) with the soles on y=0,
   and read hip, knee and ankle heights and the waist and arm boundaries. Coordinates are glTF: x right (L = +x),
   y up, z forward.
3. **Write the settings** in `mechs.json`: triangle budget, joint spots (`pelvis`, `torso`, and the +x side of
   `thigh`, `shin`, `foot`, `arm`) and cut planes (`torso_y`, `leg_top`, `knee_y`, `ankle_y`, `arm_x`, `arm_y0..1`,
   `side_x`, `crotch_x`).
4. **Cut** with Blender 5.3 as a Python module (`pip install bpy`). The script welds, decimates, puts the soles on y=0,
   cuts along flat planes and exports each part as an empty joint node holding its mesh, with `armL`/`armR` under
   the torso for recoil:
   `python -c "import sys;sys.argv=['x','raw.glb','parts.glb','mechs.json','raider'];exec(open('cut.py').read())"`
   (Running it as a script with `--` arguments crashes the bpy module on a logging double-init.)
5. **Pack** with glTF-Transform: `node pack.mjs parts.glb out.glb 1024` (512 for small mechs). This makes the
   material double-sided (cut edges are open), converts textures to WebP and compresses the meshes with meshopt.

## Gotcha
Meshopt quantization moves a mesh node's origin to its centre. That is why every part is an empty joint node with
the mesh as its child. A bare mesh node would put the walker's joints in the wrong place, and the legs come apart
mid-step.

Budgets (0.4.0): Raider 8k triangles, Striker 12k, Elite 16k, Warlord 30k.
