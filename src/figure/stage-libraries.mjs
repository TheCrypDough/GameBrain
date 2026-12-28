import {readFile} from 'node:fs/promises';

// Use exactly the installed Three modules in both the signed-in monitor
// and isolated printer. No import map, CDN or user-supplied scripts.
const addons=new URL('../examples/jsm/',import.meta.resolve('three'));
const scripts=['loaders/GLTFLoader','utils/BufferGeometryUtils','utils/SkeletonUtils'];
export const stageLibraries=new Map(await Promise.all(scripts.map(async name=>{
  const source=await readFile(new URL(name+'.js',addons),'utf8');
  const body=source.replaceAll("from 'three'","from '/cast/three.module.js'")
    .replaceAll("from '../utils/","from '/figure/");
  return ['/figure/'+name.split('/')[1]+'.js',Buffer.from(body)];
})));
