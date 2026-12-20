// Which way does a model's nose point? Prints node names and where the bulk of the vertices sits along each axis.
// usage: node tools/nose.mjs assets/m/gunship.glb ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f), root = doc.getRoot(), names = [], mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], sum = [0, 0, 0]; let n = 0;
  const parts = [];
  for (const node of root.listNodes()) {
    names.push(node.getName()); const mesh = node.getMesh(); if (!mesh) continue; const M = node.getWorldMatrix(), ps = [0, 0, 0]; let pn = 0;
    for (const p of mesh.listPrimitives()) { const a = p.getAttribute('POSITION'), v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v);
        const w = [0, 1, 2].map(r => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r]);
        for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], w[k]); mx[k] = Math.max(mx[k], w[k]); sum[k] += w[k]; ps[k] += w[k] } n++; pn++ } }
    parts.push(node.getName().split('_')[0] + ' x' + (ps[0] / pn).toFixed(1) + ' z' + (ps[2] / pn).toFixed(1)) }
  console.log('  part centres:', parts.join('; '));
  const rel = [0, 1, 2].map(k => ((sum[k] / n - (mn[k] + mx[k]) / 2) / ((mx[k] - mn[k]) / 2 || 1)).toFixed(2));
  console.log(f.split(/[\\/]/).pop(), 'size', [0, 1, 2].map(k => (mx[k] - mn[k]).toFixed(1)).join(' x '), 'bulk offset x,y,z', rel.join(', '));
  console.log('  nodes:', names.filter(Boolean).slice(0, 25).join(', '));
}
