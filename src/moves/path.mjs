// Shared by the Studio, the silent guide renderer and the Blender scene writer.
// Metres, right-handed, +Z up. Frame zero is the first exposure. A loop closes
// at frameCount, which is never rendered or exported as a second first frame.
export const presets={
  orbit:['Half orbit','Keep the subject the same size through a change of background. Try cutting as a post passes the lens.'],
  follow:['Follow the action','The glider leads. Watch where it crosses the gate, then give the eye time to catch up.'],
  dive:['High to close','Come down from the skyline and settle near the lantern. Slow before the subject fills the frame.'],
  ring:['Through the ring','Cross the arch and circle back. Replay the join and look for a jump in speed or light.'],
  portal:['Through a doorway','Let the doorway fill the picture before the next space appears. Check the sides as you cross.'],
  relay:['Action relay','Let one movement lead into the next. Pause on a discovery and speed up between subjects.']
};
export const places={harbour:'Night harbour',dune:'Amber terraces',ice:'Glacier pass'};
export const actors={lantern:'Lantern',glider:'Glider',mark:'Simple marker',none:'Empty set'};
export const shapes={wide:[16,9],square:[1,1],tall:[9,16],scope:[21,9]};
export const curves={flow:'Flow through',steady:'Straight line',soft:'Ease in and out',hold:'Hold until cut'};
export const rates=[24,25,30,48,60];
export const maxKeys=16;
const defaults=[0,0,1.35];
const point=(frame,eye,aim=defaults,subject=aim,lens=32,curve='flow')=>
  ({frame,eye:[...eye],aim:[...aim],subject:[...subject],lens,curve});
const rounded=n=>Math.round(n*1e6)/1e6+0; // Normalize -0 before a JSON round trip.

export function newMove(preset='orbit') {
  const arc=Array.from({length:9},(_,i)=>{
    const theta=i*Math.PI/8;
    return point(Math.round(i*143/8),[rounded(-6*Math.cos(theta)),rounded(-6*Math.sin(theta)),2]);
  });
  const paths={
    orbit:arc,
    follow:[
      point(0,[-4,-12,3],[-1.5,-6,2]),
      point(38,[-1.8,-7,2.8],[1,-2.8,1.5]),
      point(72,[-.9,-3.8,1.4],[0,0,1.65]),
      point(116,[1.6,1,2.9],[-1,5.5,2.4]),
      point(143,[1,4,3.1],[-1.8,7.5,2.8])
    ],
    dive:[
      point(0,[-4,-7,14],[0,2,0],defaults,24),
      point(52,[-3,-6,6],[0,.4,.9],defaults,28),
      point(98,[.4,-4,1.1],defaults,defaults,36,'soft'),
      point(143,[1,-2.9,1.5],defaults,defaults,44)
    ],
    ring:[
      point(0,[0,-4,2],[0,2,1.6],[0,3,1.5],24),
      point(24,[0,0,1.9],[0,3,1.5],[0,3,1.5],24),
      point(44,[2.6,2.4,2.4],[0,3,1.5],[0,3,1.5],28),
      point(72,[.8,6,3.2],[0,3,1.5],[0,3,1.5],32),
      point(99,[-4,3,3],[0,3,1.5],[0,3,1.5],28),
      point(118,[-4,-3,2.5],[0,2,1.6],[0,3,1.5],24),
      point(134,[-.6,-5,2.2],[0,2,1.6],[0,3,1.5],24)
    ],
    portal:[
      point(0,[-1,-7,1.65],[0,0,1.8],[0,5,1.35],40),
      point(50,[0,-2.5,1.85],[0,2,1.5],[0,5,1.35],35),
      point(76,[0,0,1.85],[0,5,1.35],[0,5,1.35],31),
      point(116,[.6,1.8,1.4],[0,5,1.35],[0,5,1.35],30,'soft'),
      point(143,[1.7,2.3,1.3],[0,5,1.35],[0,5,1.35],36)
    ],
    relay:[
      point(0,[-2,-6,2.5],[-2,-1,1.3]),
      point(13,[-1.5,-5,2],[-2,-1,1.3]),
      point(38,[3,-3,2.9],[1.5,.6,1.7]),
      point(53,[4,-1.7,2],[1.5,.6,1.7]),
      point(76,[2,5,2.8],[0,2,1.4]),
      point(87,[0,5,2],[0,2,1.4]),
      point(116,[-5.2,1.8,3],[-1.7,.6,1.9]),
      point(134,[-3,-5.6,3.2],[-2,-1,1.3])
    ]
  };
  if(!Object.hasOwn(paths,preset)) throw Error('Choose a camera move.');
  return {preset,keys:paths[preset],fps:24,frames:144,shape:'wide',loop:['ring','relay'].includes(preset),
    place:'harbour',actor:['follow','relay'].includes(preset)?'glider':'lantern'};
}

function interpolate(a,b,previous,next,t) {
  const va=(b.value-previous.value)/(b.frame-previous.frame);
  const vb=(next.value-a.value)/(next.frame-a.frame);
  // Cubic Hermite tangents use frame distances, including across the seam.
  return a.value+(b.value-a.value)*t*t*(3-2*t)
    +(b.frame-a.frame)*t*(1-t)*((1-t)*va-t*vb);
}

export function poseAt(move,frame) {
  const {keys,frames,loop}=move;
  frame=loop?((frame%frames)+frames)%frames:Math.max(0,Math.min(frames-1,frame));
  const i=keys.findLastIndex(k=>k.frame<=frame);
  const at=n=>{
    if(!loop) return keys[Math.max(0,Math.min(keys.length-1,n))];
    const cycle=Math.floor(n/keys.length);
    const key=keys[n-cycle*keys.length];
    return cycle?{...key,frame:key.frame+cycle*frames}:key;
  };
  const a=keys[i],b=at(i+1);
  if(frame===a.frame||a.curve==='hold') return {frame,eye:[...a.eye],aim:[...a.aim],subject:[...a.subject],lens:a.lens};
  const t=(frame-a.frame)/(b.frame-a.frame);
  const prev=at(i-1),next=at(i+2);
  const sample=(field,d)=>{
    const val=k=>d===undefined?k[field]:k[field][d];
    if(a.curve==='flow'){
      const key=k=>({frame:k.frame,value:val(k)});
      return rounded(interpolate(key(a),key(b),key(prev),key(next),t));
    }
    return rounded(val(a)+(val(b)-val(a))*(a.curve==='soft'?t*t*(3-2*t):t));
  };
  const vector=name=>[0,1,2].map(d=>sample(name,d));
  return {frame,eye:vector('eye'),aim:vector('aim'),subject:vector('subject'),lens:Math.max(12,Math.min(100,sample('lens')))};
}

export function bake(move) {
  return {format:'gamebrain.camera.v1',units:'metres',up:'+Z',sensorWidth:36,fps:move.fps,aspect:shapes[move.shape],
    loop:move.loop,samples:Array.from({length:move.frames},(_,n)=>poseAt(move,n))};
}

function check(ok,reason) {
  if(!ok) throw Error(reason);
}
function validVector(v){
  check(Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&Math.abs(n)<=60),
    'Use three coordinates between −60 and 60 metres.');
  return v.map(rounded);
}
export function readMove(spec) {
  const {preset,keys,frames,fps,shape,loop,place,actor}=spec??{};
  check(Object.hasOwn(presets,preset)&&Object.hasOwn(places,place)&&Object.hasOwn(actors,actor)&&
    Object.hasOwn(shapes,shape)&&[preset,place,actor,shape].every(v=>typeof v==='string')&&typeof loop==='boolean','Choose a move, stage and frame shape.');
  check(rates.includes(fps)&&Number.isInteger(frames)&&frames>=fps&&frames<=Math.min(fps*30,720),
    'Use at least a second, up to 30 seconds or 720 frames.');
  check(Array.isArray(keys)&&keys.length>=(loop?3:2)&&keys.length<=maxKeys,'Use 2 to 16 keys, or at least 3 for a loop.');
  const checked=keys.map(({frame,eye,aim,subject,lens,curve},i)=>{
    check(Number.isInteger(frame)&&frame>=0&&frame<frames&&(!i?frame===0:frame>keys[i-1].frame),
      'Start at frame 0 and put one key at each selected frame in order.');
    check(typeof curve==='string'&&Object.hasOwn(curves,curve),'Choose a transition for each key.');
    check(Number.isFinite(lens)&&lens>=12&&lens<=100,'Choose a lens between 12 and 100 mm.');
    return point(frame,validVector(eye),validVector(aim),validVector(subject),rounded(lens),curve);
  });
  check(loop||checked.at(-1).frame===frames-1,'Keep a key on the final frame of an open move.');
  const move={preset,keys:checked,fps,frames,shape,loop,place,actor};
  for(let i=0;i<frames;i++) {
    const {eye,aim}=poseAt(move,i);
    check(Math.hypot(eye[0]-aim[0],eye[1]-aim[1])>.01,'At frame '+i+' the camera looks straight up or down. Offset its aim a little.');
  }
  return move;
}

export function retimeFrame(move,frames,frame) {
  const end=m=>m-(move.loop?0:1);
  return Math.min(frames-1,Math.round(frame*end(frames)/end(move.frames)));
}

export function retime(move,frames,fps=move.fps) {
  const keys=move.keys.map(k=>({...k,frame:retimeFrame(move,frames,k.frame)}));
  return readMove({...move,keys,frames,fps});
}

export function insertKey(move,frame) {
  const base=move.keys.findLast(k=>k.frame<=frame);
  return readMove({...move,keys:move.keys.concat({...poseAt(move,frame),curve:base.curve}).sort((a,b)=>a.frame-b.frame)});
}
