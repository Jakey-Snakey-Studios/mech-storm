/* The shared studio look (lib/jss-look.js) for Mech Storm: contact shadows, worn paint and grime, sharpening and a little film grain. Full tier only.
   Keep-colours mode (display: true): materials, smoke and lasers are tone mapped and blended exactly as when drawn straight to the screen.
   ?look=0 draws the old way. core.js calls this before any material is compiled: the wear goes into three.js's own surface shader. */
import { createLook } from '../lib/jss-look.js';
export const makeFinish = (R, S, cam) => createLook({ R, S, cam, mood: { display: true, tone: R.toneMapping, exposure: R.toneMappingExposure, bloom: [0, 0, 1],
  scale: 3,                                               /* the world is seen from 90 m up, beside machines as tall as houses */
  ao: { radius: 1.2, power: 2, strength: 1, far: 110 },
  wear: { photos: true, rough: 0.45, dirt: 0.75, size: 1.4 }, sharpen: 0.3, contrast: 1, vignette: 0.08 } });   /* stronger than the shared default: from this height it hardly showed */
