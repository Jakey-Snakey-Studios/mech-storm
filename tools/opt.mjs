import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, resample, flatten, join, center } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder});
const [src, dst, targetTris = '0', size = '512'] = process.argv.slice(2);
const doc = await io.read(src); const r = doc.getRoot();
// keep one copy of each clip, named by its last part (Walk, Shoot...)
const seen = new Set();
for (const a of r.listAnimations()) { const n = a.getName().split('|').pop(); if (/\.\d{3}$/.test(n) || seen.has(n)) { a.dispose(); continue } seen.add(n); a.setName(n); }
const tris = () => { let t = 0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); t += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3 } return t };
const t0 = tris(); const tgt = +targetTris;
const steps = [dedup(), weld()];
if (tgt && t0 > tgt) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: tgt / t0, error: 0.02, lockBorder: false }));
if (!r.listSkins().length) steps.push(flatten(), join());
steps.push(resample(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+size, +size], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await doc.transform(...steps);
await io.write(dst, doc);
console.log(dst.split(/[\\/]/).pop(), 'tris', Math.round(t0), '->', Math.round(tris()), 'anims', [...seen].join(','));
