import {readPoses} from './poses.mjs';
import {looks,defaultLook,readLook} from '../cast/look.mjs';

export const bodies={
  story:['Feature animation',.213,.96,1.04],
  compact:['Cartoon',.276,.79,1.08],
  line:['Long lines',.178,1.065,.92],
  study:['Natural proportions',.139,1.045,1]
};
export const suits={rally:'Rally jacket',orbit:'Orbital suit',tailor:'Tailored vest',knit:'Street knit',
  mantle:'Courier mantle',scarf:'Wind scarf',mariner:'Mariner coat',
  solar:'Solar armor',wing:'Wing pilot suit',trail:'Trail scout pack',pulse:'Pulse suit'};
export const weaves={silk:'Silk',twill:'Twill',wool:'Heavy wool'};
export const draped=suit=>['mantle','scarf','mariner'].includes(suit);
export const moves={
  still:['Stand',96,'Watch the shoulders rise with each breath.'],
  walk:['Walk',28,'Follow the heel through contact, weight and push-off.'],
  run:['Run',20,'Watch for the moment both feet leave the ground.'],
  jump:['Jump',40,'Compare the crouch before takeoff with the softer landing.'],
  greet:['Wave',64,'The eyes lead. The wrist finishes after the elbow.'],
  guard:['Guard',56,'Read the change in weight before the hands move.']
};
export const lighting={
  atelier:[0xfff6e6,0xb9c4d5,1.66,0xffe4c7,2.38,0xfff3db,3.4],
  amber:[0xffce9a,0x957095,1.49,0xffc691,2.74,0xff9a5a,4.4],
  frost:[0xacd9ff,0x8f79c7,1.51,0xcce2ff,1.97,0x7ffde6,4.6],
  graphic:[0xffffff,0xc0d2df,2.26,0xfffaee,2.34,0xffffff,1.8]
};

export const lights={atelier:'Studio',amber:'Late sun',frost:'Blue hour',graphic:'Graphic'};
export const faces={listen:'Listen',nod:'Nod',scan:'Look around',steady:'Steady'};
export const labels={skin:'Complexion',face:'Face',hair:'Hair',cut:'Cut',beard:'Facial hair',makeup:'Makeup',
  eyes:'Eyes',expression:'Expression',hat:'Headwear',detail:'Accessory'};
const classicFigure={
  name:'New performance',body:'story',suit:'rally',motion:'walk',face:'listen',
  power:100,tempo:100,travel:false,light:'atelier',fabric:'#e65b31',trim:'#ffdd95',pants:'#273749',
  look:{...defaultLook,hat:'none',cut:'curl',expression:'soft',detail:'none'}
};

export const defaultFigure={...classicFigure,weave:'twill',breeze:0};
export function fromPortrait({look,actor}){
  return {...defaultFigure,name:actor.name.slice(0,80),look:readLook(look),fabric:looks.dye[look.dye][1],
    trim:looks.accent[look.accent][1],suit:({flight:'orbit',bridge:'tailor',slicker:'rally'})[look.wardrobe]};
}
const exact=(data,base)=>data&&typeof data==='object'&&!Array.isArray(data)&&
  Object.keys(data).length===Object.keys(base).length&&Object.keys(base).every(key=>Object.hasOwn(data,key));
export function readFigure(data){
  const demand=ok=>{if(!ok)throw new Error('Check the actor, motion and wardrobe settings.');};
  let poses;
  if(data&&Object.hasOwn(data,'poses')){
    poses=readPoses(data.poses,moves);
    const {poses:_,...rest}=data;
    data=rest;
  }
  if(exact(data,classicFigure))data={...defaultFigure,...data};
  demand(exact(data,defaultFigure)&&exact(data.look,defaultLook));
  for(const [key,options] of Object.entries({body:bodies,suit:suits,motion:moves,face:faces,light:lights,weave:weaves})){
    demand(typeof data[key]==='string'&&Object.hasOwn(options,data[key]));
  }
  demand(Number.isInteger(data.breeze)&&data.breeze>=-100&&data.breeze<=100);
  demand(typeof data.travel==='boolean'&&Number.isInteger(data.power)&&data.power>=50&&data.power<=125);
  demand(Number.isInteger(data.tempo)&&data.tempo>=50&&data.tempo<=150);
  for(const color of [data.fabric,data.trim,data.pants])demand(typeof color==='string'&&/^#[0-9a-fA-F]{6}$/u.test(color));
  if(typeof data.name!=='string'||!data.name.trim()||data.name.length>80||/[\u0000-\u001f\u007f]/u.test(data.name)){
    throw new Error('Name this performance in 80 characters or fewer.');
  }
  return {...defaultFigure,...data,name:data.name.trim(),look:readLook(data.look),...(poses&&{poses})};
}

export function timing(data){
  const frames=Math.round(moves[data.motion][1]*100/data.tempo);
  const stride=data.motion==='walk'?1.18:data.motion==='run'?2.04:0;
  return {frames,seconds:frames/24,stride:stride*bodies[data.body][2]*data.power/100};
}
