import { createHash } from 'node:crypto';
import { inspection,follow,radius,body } from './navigation.mjs';
import { roomLight } from './daylight.mjs';
import { profiles } from './surface.mjs';
import { sample,exportPlan } from './transfer.mjs';
import { addStage } from './usd-stage.mjs';
import { layoutMesh } from './kit-mesh.mjs';

const hex=v=>'#'+v.toString(16).padStart(6,'0');

export function kitFiles({plan:input,quality,time,scan,stage=false,directedFilm}){
  if(!['blockout','fast','full'].includes(quality)||time!=='measured'&&!Object.hasOwn(profiles,time))throw new Error('Choose a view and light.');
  const plan=exportPlan(input);
  if(!plan.walls.length&&!plan.floors.length&&!plan.props.length)throw new Error('Add a wall, floor or furnishing first.');
  const film=directedFilm??{fps:24,start:sample(plan.start),frames:follow(plan).map(sample)};
  const visual=layoutMesh(plan,quality,film);
  const collision=layoutMesh(plan,'blockout',null);
  const record={format:'gamebrain.layout.v1',metres:true,plan,kit:1,quality,
    axes:['east','up','south'],walker:{radius,height:body},film,checks:inspection(plan)};
  return writeKit(record,visual,collision,time,stage,scan);
}

export function writeKit(record,visual,collision,time,stage,scan){
  const {sky,sun,air,bounce,intensity,exposure,ambient,diameter}=roomLight(record.plan,record.location&&time==='lantern'?'blue':time,profiles);
  const files={'layout.glb':visual.glb,'collision.glb':collision.glb};
  const manifest={...record,
    light:{time,sun,intensity,exposure,air:hex(air),sky:hex(sky),bounce:hex(bounce),...(time==='measured'&&{ambient,diameter})},
    geometry:visual.report,collision:collision.report,scan};
  if(stage)manifest.stage=addStage(files,visual,collision,manifest);
  manifest.files=Object.fromEntries(Object.entries(files).map(([name,bytes])=>[name,{
      bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')
    }]));
  files['layout.json']=Buffer.from(JSON.stringify(manifest,null,2));
  return files;
}
