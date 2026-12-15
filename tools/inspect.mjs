import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f); const r = doc.getRoot();
  let tris = 0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); tris += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; }
  const tx = r.listTextures().map(t => { const s = t.getSize(); return s ? s.join('x') : '?' });
  console.log(f.split(/[\\/]/).pop(), 'tris', Math.round(tris), 'skins', r.listSkins().length, 'tex', tx.join(','));
  console.log('  anims:', r.listAnimations().map(a => a.getName()).join(', '));
}
