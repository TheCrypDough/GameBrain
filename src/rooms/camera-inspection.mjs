import {screenPoint} from './camera-fit.mjs';

export const cameraGoals=['Set up a shot','Return to play','Check the room'];
export const cameraConcerns=['No preference','Deep shadows','Bright surfaces','Distracting colors'];
export const cameraOptions={
  detail:['Last pair','Largest miss','Nearest detail','Farthest detail'],
  zoom:['2×','4×','Full frame'],
  light:['As shot','Lift dark areas','Dim bright areas'],
  mode:['Wipe','Dissolve'],
  color:['Color','Black and white']
};

// Deliberately leave the name, photo, lens, pose and all coordinates out
// of the assignment. Changing any of these starts a separate comparison.
export function cameraBrief(goal,{usable,rms,check,misses},[w,h],locked,walk,film,concern=cameraConcerns[0]){
  if(!cameraGoals.includes(goal)||!cameraConcerns.includes(concern))throw Error('Choose a purpose for this comparison.');
  const miss=x=>Number.isFinite(x)?x.toFixed(1)+' px':'offscreen';
  const gate=w===h?'Square':w<h?'Portrait':'Landscape';
  const result=usable?'Within tolerance.':'Blocked by mismatch.';
  return [
    goal+' · '+gate+' · '+w+' × '+h+' · lens '+(locked?'held':'estimated')+'.',
    (misses.length-1)+' fitting pairs. Average error (RMS) '+miss(rms)+'. Last pair checked separately · '+miss(check)+'.',
    'Largest miss '+miss(Math.max(...misses))+'. '+result,
    'Walking clearance '+(walk?'yes':'no')+'. Film clearance '+(film?'yes':'no')+'.',
    'Concern · '+concern+'. Suggest a local comparison. No picture or landmarks supplied.'
  ].join(' ');
}

export function landmark({camera,worst},pairs,choice){
  if(choice==='Largest miss')return worst;
  if(choice==='Last pair')return pairs.length-1;
  if(cameraOptions.detail.includes(choice)){
    const {east,height,north}=camera;
    const distances=pairs.map(([x,y,z])=>Math.hypot(x-east,y-height,z+north));
    return distances.indexOf((choice==='Nearest detail'?Math.min:Math.max)(...distances));
  }
  const index=Number(choice);
  if(!Number.isInteger(index)||index<0||index>=pairs.length)throw Error('Choose a pair.');
  return index;
}

const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

// Keep both marks in sight when possible. A very bad fit may only fit in
// the full frame. A projection behind the camera gets no invented mark.
export function closeView(camera,point,size,zoom){
  const [w,h]=size;
  const tap=point.slice(3);
  const projected=screenPoint(camera,point,size);
  const hit=projected&&projected.every((n,i)=>n>=0&&n<=size[i])?projected:null;
  const [u,v]=hit??tap;
  const scale=Math.max(1,Math.min(zoom==='4×'?4:zoom==='2×'?2:1,
    w*.76/Math.abs(u-tap[0]),h*.76/Math.abs(v-tap[1])));
  const width=w/scale,height=h/scale;
  const left=clamp((u+tap[0]-width)/2,0,w-width);
  const top=clamp((v+tap[1]-height)/2,0,h-height);
  const at=([x,y])=>[(x-left)*scale,(y-top)*scale];
  return {crop:[left,top,width,height],scale,tap:at(tap),hit:hit&&at(hit)};
}

function guide(c,{tap,hit},unit){
  c.beginPath();
  if(hit){
    c.moveTo(hit[0]-unit*7,hit[1]);c.lineTo(hit[0]+unit*7,hit[1]);
    c.moveTo(hit[0],hit[1]-unit*7);c.lineTo(hit[0],hit[1]+unit*7);
    c.moveTo(...hit);c.lineTo(...tap);
  }
  c.moveTo(tap[0]+unit*10,tap[1]);
  c.arc(...tap,unit*10,0,Math.PI*2);
  c.lineWidth=unit*3.9;c.strokeStyle='#0d2028';c.stroke();
  c.lineWidth=unit*1.6;c.strokeStyle='#ffd087';c.stroke();
}

// A viewing aid only. Both original canvases stay untouched.
export function drawComparison(canvas,photo,still,fraction,settings,view,show){
  const {width:w,height:h}=photo;
  canvas.width=w;canvas.height=h;
  const c=canvas.getContext('2d'),split=Math.round(w*fraction);
  const region=[...(view?.crop??[0,0,w,h]),0,0,w,h];
  const dissolve=settings.mode==='Dissolve';
  canvas.dataset.light=settings.light??'As shot';
  canvas.dataset.mono=String(settings.color==='Black and white');
  c.drawImage(still,...region);
  c.save();
  if(dissolve)c.globalAlpha=fraction;
  else {c.beginPath();c.rect(0,0,split,h);c.clip();}
  if(fraction>0)c.drawImage(photo,...region);
  c.restore();
  if(!dissolve&&split>0&&split<w){
    c.fillStyle='#12272d';c.fillRect(split-3,0,6,h);
    c.fillStyle='#ffe4ad';c.fillRect(split-1,0,2,h);
  }
  if(view&&show)guide(c,view,Math.max(1,w/Math.max(170,canvas.getBoundingClientRect().width)));
}
