import {angle,landKind,openingClock,readLand,landSettings} from './plan.mjs';
import {createGrid,landscapePlants} from './grid.mjs';
import {arrival,survey,clamp,radians,distance,bearing} from './traversal.mjs';
import {fps,mark} from './shots.mjs';

// The monitor and the portable walk or race use identical camera marks.
export function starterLand({land,surface,travel}){
  const file={kind:landKind,land,surface,frame:{...angle('vista'),clock:openingClock(land)}};
  const data=readLand(file),plan=landSettings(data);
  const grid=createGrid(plan),plants=landscapePlants(grid,plan);
  file.shots=worldOpening(grid,plan,plants,travel);
  return {file,grid,plants,data,plan};
}

// The same choices drive a manual setup and the camera crew's proposals.
export const moveFields={
  subject:['Aim at',{start:'Arrival',first:'Low stop',second:'High stop',third:'Far stop'}],
  direction:['Look toward',{auto:'Open view',north:'North',east:'East',south:'South',west:'West'}],
  height:['Camera height',{low:'Low',middle:'Raised',high:'Aerial'}],
  travel:['Movement',{in:'Push in',out:'Pull back',left:'Track left',right:'Track right',lift:'Rise',drop:'Descend',still:'Stay in place'}],
  lens:['Start lens',{24:'24 mm',35:'35 mm',50:'50 mm',85:'85 mm'}],
  finish:['End lens',{same:'Keep lens',24:'24 mm',35:'35 mm',50:'50 mm',85:'85 mm'}],
  speed:['Timing',{ease:'Ease in and out',linear:'Steady'}],
  seconds:['Length',{1:'1 second',2:'2 seconds',3:'3 seconds',4:'4 seconds',5:'5 seconds',6:'6 seconds'}]
};
export const firstMove={subject:'first',direction:'auto',height:'middle',travel:'in',lens:'35',finish:'same',speed:'ease',seconds:'3'};

function planFrom(site,setup,aim,degrees){
  const angle=degrees*radians,dx=Math.sin(angle),dy=Math.cos(angle);
  const {travel,lens,finish}=setup;
  const height={low:1.8,middle:9,high:24}[setup.height];
  const base=32+Number(lens)*.71+(setup.height==='high'?54:0);
  function offset(last){
    const t=last?1:-1;
    const side=travel==='left'?-t*13:travel==='right'?t*13:0;
    const range=base+(travel==='in'?-t*16:travel==='out'?t*16:0);
    const rise=(travel==='lift'&&last||travel==='drop'&&!last)?17:0;
    return {east:-dx*range+dy*side,north:-dy*range-dx*side,rise};
  }
  const a=offset(false),b=offset(true);
  // Scale the entire path near the boundary. Clipping either mark separately
  // could turn a tracking move into a nearly stationary camera.
  let scale=1;
  for(const vector of [a,b]){
    for(const axis of ['east','north']){
      const d=vector[axis];
      if(d)scale=Math.min(scale,(254-Math.sign(d)*aim[axis])/Math.abs(d));
    }
  }
  function place(at,zoom){
    const east=clamp(aim.east+scale*at.east,-254,254);
    const north=clamp(aim.north+scale*at.north,-254,254);
    const ground=Math.max(site.water,site.ground(east,north));
    const up=Math.max(aim.up-.8,ground)+height+at.rise;
    return {east,north,up,lens:Number(zoom)};
  }
  const start=place(a,lens),end=place(b,finish==='same'?lens:finish);
  // Estimate a sight line at several points in the move. Lift both marks
  // together to avoid a sudden tilt halfway across a ridge.
  let extra=0,trees=0;
  for(let i=0;i<=8;i++){
    const t=i/8;
    const east=start.east+t*(end.east-start.east),north=start.north+t*(end.north-start.north);
    const up=start.up+t*(end.up-start.up);
    const range=distance(aim,{east,north}),count=Math.ceil(range);
    if(setup.direction==='auto'){
      // Penalize trunks and crowns across the optical axis, including
      // obstacles halfway through a track whose endpoints are both clear.
      for(const [,x,y,z,h] of site.trees??[]){
        const f=clamp(((x-aim.east)*(east-aim.east)+(y-aim.north)*(north-aim.north))/(range*range),0,1);
        if(z+h<aim.up+f*(up-aim.up))continue;
        const offset=(x-aim.east-f*(east-aim.east))**2+(y-aim.north-f*(north-aim.north))**2;
        if(offset<(h*.31+.7)**2)trees++;
      }
    }
    for(let j=1;j<=count;j++){
      const f=j/count;
      const terrain=site.ground(aim.east+f*(east-aim.east),aim.north+f*(north-aim.north));
      extra=Math.max(extra,aim.up+(terrain+.48-aim.up)/f-up);
    }
  }
  function mark(view){
    const up=Math.min(350,view.up+extra);
    const heading=(bearing(view,aim)+360)%360;
    const pitch=clamp(Math.atan2(aim.up-up,distance(aim,view))/radians,-77,77);
    return {...view,up,heading,pitch};
  }
  // Favor breathing room above the horizon, especially for the wide
  // establishing shot. Score the sight line past the target as well.
  let skyline=0;
  if(setup.direction==='auto'){
    for(const view of [start,end]){
      const d=distance(view,aim);
      const pitch=Math.atan2(aim.up-view.up-extra,d);
      const half=Math.atan(10.125/view.lens);
      let ridge=0;
      for(let depth=4;depth<240;depth+=5){
        const x=aim.east+(aim.east-view.east)*depth/d,y=aim.north+(aim.north-view.north)*depth/d;
        if(Math.abs(x)>254||Math.abs(y)>254)break;
        ridge=Math.max(ridge,Math.atan2(site.ground(x,y)-view.up-extra,d+depth));
      }
      skyline+=Math.max(0,(ridge-pitch)/half-.64);
    }
  }
  const score=skyline*50+trees*8+extra*4+(1-scale)*65+Math.abs(start.up-end.up)-a.rise-b.rise+
    Math.abs(Math.min(start.up,end.up)-aim.up-height);
  return {score,start:mark(start),end:mark(end)};
}

export function readMove(setup){
  const choices={};
  for(const [key,[,options]] of Object.entries(moveFields)){
    if(typeof setup?.[key]!=='string'||!Object.hasOwn(options,setup[key]))throw new Error('Check the camera choices.');
    choices[key]=setup[key];
  }
  return choices;
}

export function planMove(site,setup){
  readMove(setup);
  const target=[site.start,...site.route][['start','first','second','third'].indexOf(setup.subject)];
  const aim={east:target.east,north:target.north,up:Math.max(target.z,site.water)+1.6};
  const headings=setup.direction==='auto'?Array.from({length:12},(_,i)=>30*i):[
    {north:0,east:90,south:180,west:270}[setup.direction]];
  const {start,end}=headings.map(yaw=>planFrom(site,setup,aim,yaw)).sort((a,b)=>a.score-b.score)[0];
  const moving=setup.travel!=='still'||start.lens!==end.lens;
  return {start,...(moving&&{end}),aim,frames:Number(setup.seconds)*fps,motion:setup.speed};
}

export function opening(site){
  return [
    planMove(site,{...firstMove,subject:'start',height:'high',travel:'in',lens:'24'}),
    planMove(site,{...firstMove,subject:'first',height:'low',travel:'left',lens:'35'}),
    planMove(site,{...firstMove,subject:'second',travel:'lift',lens:'35',finish:'24'})
  ];
}

// Compute the marks once in the browser from the actual landscape mesh.
// Subsequent edits preserve these marks just like a manually aimed shot.
export function worldOpening(grid,plan,plants,travel){
  return playableOpening(survey(grid,plan,plants),plan.generator.landform,travel);
}

// Find the same two marks whether the creator starts with a sentence or
// with terrain they have already shaped. Never recalculate a saved shot.
export function playableOpening(site,landform,travel){
  const mountain=landform==='mountains';
  const first=planMove(site,{...firstMove,travel,seconds:'2',lens:'24',height:'high',
    subject:mountain?'second':'first'});
  const end=mark({...arrival(site),lens:24});
  // In a deep valley show the ridge at the start of the descent. Leave
  // enough height for a reveal without making every hill a long dive.
  const rise=mountain?clamp((site.route[1].z-end.up)*.8,17,72):17;
  const start={...end,pitch:mountain?-6:-29,up:end.up+rise};
  return [first,{start,end,frames:2*fps,motion:'ease'}];
}
