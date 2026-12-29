import {actions,expressions} from './blocking.mjs';

export const angles={both:'Two shot',lead:'First actor close-up',partner:'Partner close-up'};
export const possession={lead:'First actor',crossing:'Between hands',partner:'Partner',off:'Out of sight'};

// One exposure clock for both actors and the cut. A redraw never invents
// a new hold, even if a director changes the framing or swaps performers.
export function responses(scene){
  for(const [index,row] of scene.poses.entries()){
    Object.assign(row,{reaction:index?'rest':'listen',emotion:'auto',turn:false,across:0,
      elevation:0,angle:'both',holder:'lead'});
  }
  return scene;
}
export function exchange(scene){
  const beats=[
    ['rest','listen','both','lead'],
    ['look','blink','partner','lead'],
    ['point','look','lead','lead'],
    ['step','listen','both','lead'],
    ['reach','reach','both','lead'],
    ['reach','reach','both','crossing'],
    ['recover','reach','both','partner'],
    ['blink','listen','partner','partner'],
    ['smile','bow','lead','partner'],
    ['wave','wave','both','partner']
  ];
  for(const [i,row] of scene.poses.entries()){
    const [act,reaction,angle,holder]=beats[i];
    Object.assign(row,{action:act==='smile'?'rest':act,face:act==='smile'?'smile':'auto',
      reaction,angle,holder,x:i<3?-18:i===3?-8:8,across:i<3?10:-8,
      emotion:i===7?'surprise':i===9?'smile':'auto'});
  }
  return scene;
}

function place(desk,mark,x,y,magnify){
  const xy=mark.xy.map((value,i)=>{
    const size=i%2?desk.height:desk.width;
    return Math.round(5000+(value-5000)*magnify+(i%2?y:x)*10000/size);
  });
  const width=Math.max(1,Math.round(mark.width*magnify));
  if(width<=128)return [{...mark,width,xy}];
  // A close-up can make the coat wider than one brush. Build its rounded
  // edge with overlapping strokes, each within the ordinary editor limit.
  const radius=(width-128)/2;
  return Array.from({length:12},(_,j)=>{
    const theta=j*Math.PI/6;
    const dx=Math.round(Math.cos(theta)*radius*10000/desk.width);
    const dy=Math.round(Math.sin(theta)*radius*10000/desk.height);
    return {...mark,width:128,xy:xy.map((v,i)=>v+(i%2?dy:dx))};
  });
}

export function together(desk,row,take,{frame,stance}){
  const {partner,actor,theme,prop}=take;
  const {reaction,emotion,turn,across,elevation,angle,holder}=row;
  if(!Object.hasOwn(actions,reaction)||!Object.hasOwn(expressions,emotion)||typeof turn!=='boolean'||
    !Number.isInteger(across)||Math.abs(across)>100||!Number.isInteger(elevation)||Math.abs(elevation)>40||
    !Object.hasOwn(angles,angle)||!Object.hasOwn(possession,holder))
    throw new Error('Check the reaction and camera for this drawing.');
  const width=desk.width;
  const scale=Math.min(1.09,width/862);
  const home=Math.min(218,width*.218),room=Math.min(home-44,width/2-180*scale-home);
  // Keep the performers on their respective sides of the eye line. Wide
  // formats leave room to move while portrait drawings scale to fit both.
  const positions=[-home+row.x*room/100,home+across*room/100];
  const first={...row,x:0};
  const other={...first,action:reaction,face:emotion,lift:elevation,flip:!turn,
    motion:row.motion&&{...row.motion,to:row.motion.toPartner}};
  const pair=[first,other];
  const bodies=pair.map(pose=>stance(desk,pose));
  const hands=bodies.map(({arm},i)=>({
    x:positions[i]+scale*(pair[i].flip?-1:1)*(arm[4]+13),
    y:scale*(arm[5]-11)
  }));
  // In a two shot, follow both moving wrists. Draw a single object, even
  // between two different owners. Keep the same hand when the shot cuts.
  const to=row.motion?.toHolder;
  const passing=angle==='both'&&holder!=='off'&&to&&to!=='off'&&to!==holder;
  const indexOf=key=>key==='lead'?0:key==='partner'?1:.5;
  const ratio=indexOf(holder)+(passing?(indexOf(to)-indexOf(holder))*row.motion.t:0);
  const middle={
    x:((1-ratio)*hands[0].x+ratio*hands[1].x-positions[0])/scale,
    y:((1-ratio)*hands[0].y+ratio*hands[1].y)/scale-20*ratio*(1-ratio)
  };
  const result={hold:row.hold,note:row.note,ink:[],paint:[]};
  for(const [i,pose] of pair.entries()){
    const side=i?'partner':'lead';
    const close=angle===side;
    if(!close&&angle!=='both')continue;
    const transfer=(passing||holder==='crossing'&&angle==='both')&&!i;
    const art=frame(desk,theme,i?partner:actor,pose,(!passing&&holder===side)||transfer?prop:'none',transfer?middle:null);
    const {neck,fold,lean,look}=bodies[i];
    const zoom=close?Math.min(2.42,width/378):scale;
    const headX=(lean+look*6)*(pose.flip?-1:1);
    const x=close?(i?1:-1)*width*.112-headX*zoom:positions[i];
    const y=close?-78-(neck-61+fold*.12)*zoom:218*(1-scale);
    for(const key of ['paint','ink'])for(const mark of art[key])result[key].push(...place(desk,mark,x,y,zoom));
  }
  return result;
}
