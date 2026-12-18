# Mech Cut Pipeline

Turns a Meshy text-to-3D mech into the rigid parts `src/walker.js` drives.

1. `cut.py` (Blender 5.3 as a Python module, `pip install bpy`): welds, decimates (~0.9% of Meshy's 5M triangles),
   puts the soles on y=0, cuts along flat planes into pelvis, torso, thighL/R, shinL/R, footL/R, plus armL/armR
   parented to the torso (for recoil), each with its origin on its joint. Joint spots (`J`) and cut heights are per mech:
   find them from front/side orthographic renders and height slices of the vertices.
   Run: `python -c "import sys;sys.argv=['x','raw.glb','parts.glb','0.009'];exec(open('cut.py').read())"`
   (run as a script with `--` arguments, the bpy module crashes on a logging double-init).
2. `pack.mjs` (glTF-Transform): double-sided material (cut edges are open), WebP textures, meshopt.
   `node pack.mjs parts.glb out.glb 1024`

Warlord style frame: Meshy preview 01a28ab4-4568-7564-bb76-ebd9c1b1f309, refine 01a28ab5-4a0c-7608-b4b3-6aee04f1adeb (30 credits).
