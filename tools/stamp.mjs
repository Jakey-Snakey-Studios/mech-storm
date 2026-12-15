// Stamps every src module with the game's VERSION in index.html's import map, so phones never mix a new page with cached old code.
// run before each push: node tools/stamp.mjs
import fs from 'node:fs'; import path from 'node:path';
const R = path.resolve(import.meta.dirname, '..'), v = fs.readFileSync(R + '/src/game.js', 'utf8').match(/const VERSION = '([^']+)'/)[1];
const map = { three: './lib/three.module.min.js', 'three/addons/': './lib/jsm/' };
for (const f of fs.readdirSync(R + '/src').filter(f => f.endsWith('.js'))) map['./src/' + f] = './src/' + f + '?v=' + v;
let h = fs.readFileSync(R + '/index.html', 'utf8');
h = h.replace(/<script type="importmap">.*?<\/script>/, '<script type="importmap">' + JSON.stringify({ imports: map }) + '</script>');
h = h.replace(/<script type="module" src="src\/game\.js[^"]*"><\/script>/, `<script type="module" src="src/game.js?v=${v}"></script>`);
fs.writeFileSync(R + '/index.html', h); console.log('stamped', v);
