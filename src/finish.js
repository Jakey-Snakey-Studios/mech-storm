/* The shared studio look (lib/jss-look.js) for Mech Storm: contact shadows, worn paint and grime, sharpening and a little film grain. Full tier only.
   Keep-colours mode (display: true): materials, smoke and lasers are tone mapped and blended exactly as when drawn straight to the screen.
   ?look=0 draws the old way. core.js calls this before any material is compiled: the wear goes into three.js's own surface shader. */
import { createLook } from '../lib/jss-look.js';
export const makeFinish = (R, S, cam) => createLook({ R, S, cam, mood: { display: true, tone: R.toneMapping, exposure: R.toneMappingExposure, bloom: [0, 0, 1],
  scale: 3,                                               /* the world is seen from 90 m up, beside machines as tall as houses */
  ao: { radius: 0.9, far: 110 }, wear: { photos: true }, vignette: 0.08 } });
