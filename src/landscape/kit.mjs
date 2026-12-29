import {zipSync,strToU8} from '../cast/fflate.module.js';
import {arrival,survey} from './traversal.mjs';
import {cameraFrames,fps,readShots} from './shots.mjs';
import {landKind,readLand,readView} from './plan.mjs';
import {readSurface} from './surfaces.mjs';
import {moods} from './light.mjs';
import {eye} from './scene.mjs';

function kitData({plan,land,view,clock,surface,grid,plants,mode,opening}){
  const roots=mode==='bare'?[]:plants;
  const site=survey(grid,plan,roots);
  const player=arrival(site);
  const point=p=>[p.east,p.z,-p.north];
  const level=plan.water;
  const runtime={
    start:point(site.start),heading:player.heading,pitch:player.pitch,
    stops:site.route.map(p=>({name:p.name,point:point(p)})),
    trunks:site.trees.map(([,east,north,up,height])=>[east,up,-north,height]),
    conditions:{...plan.profile,waterLevel:level},light:land.light,clock
  };
  const recipe={kind:landKind,land:readLand({kind:landKind,land}),surface:readSurface({surface})};
  if(mode==='bare')recipe.land.trees='open';
  const {position}=readView({frame:{...view,clock}});
  recipe.frame={...position,clock};
  if(opening?.length){
    recipe.shots=readShots({shots:opening});
    const frames=cameraFrames(recipe,site).map(({index,second,view})=>({shot:index+1,time:second,...view}));
    runtime.opening={fps,frames};
  }
  return {recipe,runtime};
}
export async function godotKit(source,model,project){
  const response=await fetch(project+'/landscape/godot',{headers:{accept:'application/json'}});
  if(response.redirected||!response.ok)throw new Error('Reopen the editor to export this project.');
  const scripts=await response.json();
  const {runtime,recipe}=kitData(source);
  const files={'Landscape.glb':new Uint8Array(model),'world.json':strToU8(JSON.stringify(runtime)+'\n'),
    'recipe.json':strToU8(JSON.stringify(recipe,null,2)+'\n')};
  for(const name of ['project.godot','World.tscn','World.gd','Explorer.gd','Conditions.gd','Opening.gd','README.md',
      'export_presets.cfg','sampler.gd','water.gdshader','water-surface.gdshaderinc']){
    if(typeof scripts[name]!=='string'||!scripts[name].trim())throw new Error('Incomplete player source.');
    files[name]=strToU8(scripts[name]);
  }
  return zipSync(files,{level:1});
}

export function blenderSheet(source){
  const {runtime,recipe}=kitData(source);
  const {fov}=eye(source.view,source.grid,source.plan);
  const sheet={
    fps,frames:runtime.opening?.frames??[],clock:recipe.frame.clock,
    overviewLens:10.125/Math.tan(fov*Math.PI/360),
    lighting:moods[recipe.land.light],surf:recipe.land.surf
  };
  return {recipe,sheet};
}

export async function blenderKit(source,model,project){
  const response=await fetch(project+'/landscape/blender',{headers:{accept:'application/json'}});
  if(response.redirected||!response.ok)throw new Error('Reopen Landscape to get the Blender builder.');
  const scripts=await response.json();
  const {recipe,sheet}=blenderSheet(source);
  const files={'Landscape.glb':new Uint8Array(model),
    'cameras.json':strToU8(JSON.stringify(sheet)+'\n'),
    'recipe.json':strToU8(JSON.stringify(recipe,null,2)+'\n')};
  for(const name of ['private-scene.py','build_landscape.py','README.md']){
    if(typeof scripts[name]!=='string'||!scripts[name].trim())throw new Error('Incomplete Blender builder.');
    files[name]=strToU8(scripts[name]);
  }
  return zipSync(files,{level:1});
}
