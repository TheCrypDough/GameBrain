import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { districtTriangles, streetTriangles } from '../environment-district.mjs';
import { geographicCity, loadGeographicTerrain } from '../environment-geography.mjs';
import { composeLandscape, maxLandscapeTiles } from '../environment-landscape.mjs';
import { StudioError } from '../studio-fields.mjs';
import { groundField, triangleBudget } from './field.mjs';
import { example } from './sample.mjs';

export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tooBig=()=>new StudioError('Open one terrain tile or a smaller district. A scout holds up to 350,000 triangles and 192 MiB of input archives.',422);

export function sources(library,project,key) {
  if (key==='bell-hill')return {key,digest:hash(['Bell Hill',1])};
  if (!/^(?:city|tile)-[a-f0-9-]{36}$/u.test(key)) throw new StudioError('Choose a saved terrain or city.');
  const id=key.slice(5);
  const city=key.startsWith('city-')?library.pinnedCity(project,id):null;
  const ids=city ? [city.receipt.terrain,...(city.receipt.companions??[])].map(t=>t.sceneVersion):[id];
  if(ids.length>maxLandscapeTiles)throw tooBig();
  const tiles=ids.map(id=>library.pinnedTerrain(project,id));
  const kit=o=>library.version(o.kit_asset,o.kit_version);
  const inputs=[...tiles,...(city?[city]:[])];
  const archives=inputs.map(kit);
  const triangles=tiles.reduce((n,t)=>n+(t.receipt.grid.columns-1)*(t.receipt.grid.rows-1)*2,0);
  if(triangles>triangleBudget || archives.reduce((n,f)=>n+f.size,0)>192*1024*1024)throw tooBig();
  const pins=inputs.map((input,i)=>({scene:input.id,kit:archives[i].id,sha256:archives[i].sha256,receipt:hash(input.receipt)}));
  return {key,pins,digest:hash([key,pins]),tiles:tiles.map((terrain,i)=>({terrain,kit:archives[i]})),
    citySource:city&&{city,kit:archives.at(-1)}};
}

function batch(budget) {
  let size=0, buffer=new Float32Array(9000);
  function take(...points) {
    if(++budget.count>triangleBudget)throw tooBig();
    if(size===buffer.length) {
      const larger=new Float32Array(Math.min(triangleBudget*9,2*size));
      larger.set(buffer);
      buffer=larger;
    }
    for(const [x,n,h] of points) {buffer[size++]=x;buffer[size++]=h;buffer[size++]=-n;}
  }
  return {take, array:()=>buffer.subarray(0,size)};
}
function suggested(field) {
  const {west,east,north,south}=field.bounds;
  const span=Math.min(east-west,north-south);
  const stops=[.15,.50,.85].map((t,i)=>{
    const x=(west+east)/2, y=south+t*(north-south);
    const ground=field.ground(x,y);
    const high=field.high+Math.max(6,span*.14);
    return {east:x,north:y,height:Math.min(10000,Math.ceil(high-ground)),heading:0,pitch:-24-i*11,fov:72,seconds:4};
  });
  return {name:'First pass',stops};
}

async function assemble(input,libraryFiles,scratch) {
  const tiles=[];
  for(const item of input.tiles)tiles.push(await loadGeographicTerrain(item,libraryFiles,scratch,tiles.length+1));
  const {bounds:g}=await composeLandscape(tiles);
  const bounds={west:g.westMeters,east:g.eastMeters,north:g.northMeters,south:g.southMeters};
  const size={count:0},land=batch(size),buildings=batch(size),paved=batch(size);
  for (const t of tiles)await streetTriangles(await readFile(t.files['terrain.glb']),land.take);
  const {citySource}=input;
  const credit=({credit,rights})=>({credit,rights});
  const credits=tiles.map(t=>credit(t.receipt.source));
  let counts={placed:0,reported:0,floors:0,fallback:0};
  if (citySource) {
    const {files,city,source}=await geographicCity({tiles,citySource,libraryFiles,scratch});
    for(const {model} of city.chunks??[{model:'district.glb'}])
      await districtTriangles(await readFile(files[model]),city.terrainMesh,buildings.take);
    for(const {model} of city.streets?.models??[])
      await streetTriangles(await readFile(files[model]),paved.take);
    credits.push(credit(source));
    const {placed,reported,floors,fallback}=citySource.city.receipt.summary;
    counts={placed,reported,floors,fallback};
  }
  const scene={bounds,terrain:land.array(),city:buildings.array(),street:paved.array(),anchor:tiles[0].receipt.anchor,
    generated:tiles.some(t=>t.receipt.source.kind==='procedural')||!!citySource?.city.receipt.source.generation,
    credits:credits.filter((v,i)=>i===credits.findIndex(c=>c.credit===v.credit&&c.rights===v.rights)),counts};
  return scene;
}

export async function loadScene(input,libraryFiles) {
  if (input.key==='bell-hill') {
    const scene=example();
    return {scene,field:groundField(scene)};
  }
  if(!libraryFiles)throw new StudioError('Enable private Library storage to scout a saved landscape.',409);
  const scratch=await mkdtemp(join(tmpdir(),'gb-scout-'));
  try {
    const scene=await assemble(input,libraryFiles,scratch);
    const field=groundField(scene);
    scene.plan=suggested(field);
    return {scene,field};
  } catch(error) {
    if(error instanceof StudioError)throw error;
    throw new StudioError('Check that the terrain, streets and city files still match their recipes and fit the scout.',409);
  } finally {await rm(scratch,{recursive:true,force:true,maxRetries:3});}
}

export function encodeScene({terrain,city,street,...rest}) {
  const base64=array=>Buffer.from(array.buffer,array.byteOffset,array.byteLength).toString('base64');
  return {...rest,terrain:base64(terrain),city:base64(city),street:base64(street)};
}
