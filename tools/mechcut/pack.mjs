import {NodeIO} from '@gltf-transform/core';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,prune,weld,textureCompress,meshopt,reorder} from '@gltf-transform/functions';
import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';import sharp from 'sharp';
await MeshoptEncoder.ready;await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder,'meshopt.decoder':MeshoptDecoder});
const [src,dst,size='1024']=process.argv.slice(2);const d=await io.read(src);
for(const t of d.getRoot().listTextures())console.log('tex',t.getName(),t.getSize());
for(const m of d.getRoot().listMaterials())m.setDoubleSided(true);await d.transform(dedup(),weld(),prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[+size,+size],quality:82}),meshopt({encoder:MeshoptEncoder,level:'medium'}));
await io.write(dst,d);
