/* Broken concrete: chunks of a scanned road barrier (Poly Haven, CC0), shattered in tools/make-rubble.py.
   Each chunk fills a 1 m box, so every user scales its own copies. CHUNK.geo stays empty if the file fails to load, and users keep their plain shape. */
import { opt } from './core.js';

export const CHUNK = { geo: [] };
export async function loadRubble() {
  const g = await opt('assets/m/rubble.glb'); if (!g) return;
  g.scene.updateMatrixWorld(true);
  g.scene.traverse(o => { if (o.isMesh) CHUNK.geo.push(o.geometry.clone().applyMatrix4(o.matrixWorld)) });
}
