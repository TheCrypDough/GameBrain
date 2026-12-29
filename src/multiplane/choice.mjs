import {uuid,sample,gates,projection} from './model.mjs';

export const directions=['left','right'];
const check=(ok,error='Check the choices for this scene.')=>{if(!ok)throw new Error(error);};
function fields(value,keys){
  check(value&&typeof value==='object'&&!Array.isArray(value)&&
    keys.length===Object.keys(value).length&&keys.every(k=>Object.hasOwn(value,k)));
}
const line=(text,n)=>typeof text==='string'&&text.trim()&&text.length<=n&&!/[\p{Cc}\p{Cs}]/u.test(text);

export function actors(shot){
  return shot.layers.flatMap(({visible,source},index)=>visible&&
    (source.art==='walker'||source.kind==='image'||source.kind==='drawing'&&source.channel!=='back')?[index]:[]);
}

export function firstChoice(shot){
  const options=actors(shot);
  const actor=options.find(index=>shot.layers[index].source.art==='walker')??options[0]??-1;
  const frame=Math.max(shot.layers[actor]?.source.start??0,Math.floor(shot.frames*.5));
  return {actor,frame,pace:3,question:'Where will you go?',
    left:{label:'Go back',line:'You turn back.',take:null},right:{label:'Keep going',line:'You cross to the other side.',take:null}};
}

export function stage(shot,{actor,frame}){
  const layer=shot.layers[actor],camera=sample(shot.camera,frame),pose=sample(layer.keys,frame);
  const [w,h]=gates[shot.size],view=projection(camera,layer,pose,w,h);
  return {camera,pose,view,w,h};
}

export function readChoice(data,shot){
  fields(data,['actor','frame','pace','question',...directions]);
  check(Number.isInteger(data.frame)&&data.frame>=0&&data.frame<shot.frames,'Pick a frame within the opening shot.');
  check(actors(shot).includes(data.actor),'Add a visible courier, picture or drawing with a figure to the opening shot.');
  const {view,w,h}=stage(shot,data);
  check((shot.layers[data.actor].source.start??0)<=data.frame&&view.opacity>0,
    'Give control after this performer appears.');
  check(view.x>=w*.12&&view.x<=w*.88&&view.y>=h*.05&&view.y<=h*.95,
    'Choose a frame where the center of the performer is inside the action area. Leave space on both sides.');
  check(Number.isInteger(data.pace)&&data.pace>=1&&data.pace<=10&&line(data.question,96),
    'Choose 1–10 seconds to cross the frame and write a question up to 96 characters.');
  for(const side of directions){
    const exit=data[side];
    fields(exit,['label','line','take']);
    check(line(exit.label,36)&&line(exit.line,120)&&(exit.take===null||uuid(exit.take)),
      'Give each path a name and a short ending. Choose an optional shot from this project.');
  }
  check(data.left.label.trim().toLowerCase()!==data.right.label.trim().toLowerCase(),'Give the player two different choices.');
  return data;
}

// Travel is measured in frame widths per second. The camera follows a
// quarter of the distance. An actor on a nearer plane travels fewer cm.
export function pathOf(shot,choice){
  const {camera,view,w,pose}=stage(shot,choice);
  const scale=w/(view.perCm*.75),actor=shot.layers[choice.actor];
  const stride=actor.depth*.72*(pose.scale/100)*272/384;
  const lo=.065-view.x/w,hi=.935-view.x/w;
  let offset=0,travel=0,sign=1,moving=false;
  return {
    step(direction,seconds){
      const previous=offset;
      offset=Math.max(lo,Math.min(hi,offset+direction*seconds/choice.pace));
      travel+=Math.abs(previous-offset)*scale;
      moving=offset!==previous;
      if(moving)sign=Math.sign(offset-previous);
      return offset<=lo?'left':offset>=hi?'right':null;
    },
    view(elapsed){
      const dx=offset*scale;
      return {camera:{...camera,x:camera.x+.25*dx},actor:choice.actor,dx,sign,moving,travel,stride,
        elapsed:Math.floor(elapsed*shot.fps)};
    }
  };
}

export function shotSettings(shot,frame){
  const cam=sample(shot.camera,frame);
  return [
    ['Shot',`${shot.size}, ${shot.frames} frames at ${shot.fps} fps, frame ${frame} (first is 0)`],
    ['Camera',`${Math.round(cam.lens)} mm, truck ${Math.round(cam.x)} cm, lift ${Math.round(cam.y)} cm, dolly ${Math.round(cam.z)} cm`],
    ['Depth',`${shot.layers.filter(l=>l.visible).map(l=>l.depth).sort((a,b)=>a-b).join(', ')} cm, focus ${Math.round(cam.focus)} cm from lens, defocus ${Math.round(cam.blur)} px`],
    ['Timing',`${shot.camera.length} camera keys, ${shot.layers.filter(l=>l.visible).length} visible layers`]
  ];
}
