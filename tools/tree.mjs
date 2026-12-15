import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer'; import { getBounds } from '@gltf-transform/core';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
for (const f of process.argv.slice(2)) { const d = await io.read(f); const sc = d.getRoot().getDefaultScene() || d.getRoot().listScenes()[0];
  const b = getBounds(sc); const sz = b.max.map((v,i)=>(v-b.min[i]).toFixed(1));
  let tris=0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()){const i=p.getIndices(); tris+=(i?i.getCount():p.getAttribute('POSITION').getCount())/3}
  const tops = []; const walk=(n,dep)=>{ if(dep>3) return; const kids=n.listChildren(); if(kids.length>1 && kids.length<60){ for(const k of kids){const kb=getBounds(k); tops.push(k.getName()+'['+kb.max.map((v,i)=>(v-kb.min[i]).toFixed(1)).join('x')+']')} return } for(const k of kids) walk(k,dep+1) };
  for (const n of sc.listChildren()) walk(n,0);
  console.log(f.split(/[\\/]/).pop(), 'size', sz.join('x'), 'tris', Math.round(tris), 'mats', d.getRoot().listMaterials().length, '\n   parts:', tops.slice(0,30).join(' '));
}
