import {draft,triangles} from './district.mjs';

const amount=(name,label,value,min,max)=>({name,label,value,min,max});
const menu=(name,label,value,options)=>({name,label,value,options});
const lens=amount('lens','Lens · mm',35,18,85);
const eye=amount('height','Camera height · cm',155,60,220);
const sun=amount('sun','Key azimuth · °',295,0,359);
const finish=menu('finish','Surface','oxide',{oxide:'Vermilion enamel',mist:'Mint ceramic',brass:'Brushed brass'});
const shade=menu('light','Light','evening',{morning:'Daylight',evening:'Twilight',off:'Unlit signs'});
const form=menu('form','Repeat a shape','fork',{fork:'Split crown',rail:'Cross rail',ring:'Circular vent'});
const stage=(title,help,fields)=>({title,help,fields});
export const sets={
  vstage:stage('Cover the camera move',
    'Scrub across the physical deck and virtual skyline. Check both ends and the reversal. A striped gap means the wall would run out of image.',[
      {...lens,value:30},eye,amount('travel','Total travel · cm',300,0,800),
      amount('wall','Camera to wall · cm',950,600,1600),
      amount('width','Wall width · cm',1500,400,3200),amount('roof','Wall height · cm',550,250,1000),shade
    ]),
  platefit:stage('Seat a prop in a photograph',
    'Fit a service beacon to a level floor. Set the horizon and camera height, then tap a ground point below the horizon. The location is an estimate from your inputs.',[
      lens,eye,amount('horizon','Horizon from top · %',47,15,80),
      amount('x','Contact from left · %',50,1,99),amount('y','Contact from top · %',80,17,99),
      sun,menu('bounce','Reflected light','sand',{sand:'Warm pavement',grass:'Grass',blue:'Cool stone'}),
      menu('edge','Foreground edge','none',{none:'No obstruction',left:'Cover left',right:'Cover right'}),
      amount('cut','Edge from left · %',43,1,99),finish
    ]),
  lowmesh:stage('Test two levels of detail',
    'Orbit the same beacon at two distances. Compare the near and far meshes in silhouette. Use the measured triangle counts to choose a version for your game.',[
      menu('level','Export detail','hero',{hero:'Near mesh',lod:'Far mesh'}),
      menu('sides','Sides on near body','8',{'6':'Six','8':'Eight','12':'Twelve','16':'Sixteen'}),
      amount('budget','Target triangles',400,30,5000),amount('range','Near view · cm',520,420,1200),
      amount('far','Far view · cm',1500,400,5000),finish,sun
    ]),
  futurekit:stage('Build a visual language',
    'Repeat one motif on a prop, a service bay and a tower. Break it once. Turn the signs off to see if the destination still stands out.',[
      form,finish,menu('exception','Break the pattern','bay',{beacon:'Service beacon',bay:'Middle bay',tower:'Signal tower'}),
      menu('variation','Exception','raised',{raised:'Add a mast',missing:'Omit the motif',double:'Repeat twice'}),
      menu('pitch','Spacing · m','5',{'4':'Four','5':'Five','6':'Six'}),shade,{...lens,value:27}
    ])
};
export function defaults(key){
  return Object.fromEntries(sets[key].fields.map(f=>[f.name,f.value]));
}
export const fps=24,frames=48,aperture=36,filmHeight=20.25;
const meters=v=>(v/100).toFixed(2)+' m';
const fixed=v=>v.toFixed(2);
function check(pass,message){if(!pass)throw new Error(message);}
function controls(key,values){
  check(typeof key==='string'&&Object.hasOwn(sets,key),'Choose a supported set.');
  const {fields}=sets[key];
  check(values&&typeof values==='object'&&!Array.isArray(values)&&Object.keys(values).length===fields.length,
    'Use only the controls on this set.');
  return Object.fromEntries(fields.map(({name,label,min,max,options})=>{
    const v=values[name];
    check(Object.hasOwn(values,name)&&(options?typeof v==='string'&&Object.hasOwn(options,v):Number.isInteger(v)&&v>=min&&v<=max),
      options?'Choose '+label+'.':label+' must be a whole number from '+min+' to '+max+'.');
    return [name,v];
  }));
}

// All views use a 36 × 20.25 mm image area. Y is up. A level camera
// points down -Z. Wall dimensions and clearances below are in cm.
export function wallCoverage(s){
  const half=s.wall*aperture/(2*s.lens),up=s.wall*filmHeight/(2*s.lens);
  const side=s.width/2-half-s.travel/2,head=s.roof-s.height-up;
  return {side,head,pass:side>=0&&head>=0,needWidth:Math.ceil(2*half+s.travel),needHeight:Math.ceil(s.height+up)};
}
function contact(s){
  const pitch=Math.atan((s.horizon/100-.5)*filmHeight/s.lens);
  const c=Math.cos(pitch),r=Math.sin(pitch);
  const x=(s.x/100-.5)*aperture/s.lens,y=(.5-s.y/100)*filmHeight/s.lens;
  const dy=c*y+r,dz=r*y-c;
  check(dy<0&&s.y>=s.horizon+2,'Place the contact at least two percent below the horizon.');
  const t=-s.height/(100*dy);
  check(t<=100,'Move the contact farther below the horizon or shorten the lens to stay inside 100 m.');
  return {pitch,point:[x*t,0,dz*t],depth:t};
}
export function view(trial,frame,far=false){
  const {key,settings:s,placement}=trial;
  const angle=frame*2*Math.PI/frames;
  const slide=-Math.cos(angle);
  if(key==='lowmesh'){
    const radius=(far?s.far:s.range)/100;
    return {at:[Math.sin(angle)*radius,1.42,Math.cos(angle)*radius],yaw:angle,pitch:-Math.atan2(.55,radius),lens:38};
  }
  if(key==='platefit')return {at:[0,s.height/100,0],yaw:0,pitch:placement.pitch,lens:s.lens};
  if(key==='vstage')return {at:[s.travel/200*slide,s.height/100,0],yaw:0,pitch:0,lens:s.lens};
  return {at:[slide*Number(s.pitch)*.45,2.2,6.25],yaw:0,pitch:.075,lens:s.lens};
}

function describe(key,s,scene,placement){
  if(key==='vstage'){
    const w=wallCoverage(s);
    const clearance=(v,edge)=>(v&&Math.abs(v)<.5?'<0.005':Math.abs(v/100).toFixed(2))+' m '+(v<0?'short':'spare')+' '+edge;
    const note=clearance(w.side,'at the side')+', '+clearance(w.head,'at the top');
    return {warn:!w.pass,caption:w.pass?'Wall covers the full move':'Exposed edge',
      cue:note+'. Minimum wall '+w.needWidth+' × '+w.needHeight+' cm before safety margin.',
      facts:{join:'Level camera at '+meters(s.height)+'. Floor joins a '+meters(s.width)+' × '+meters(s.roof)+' wall at '+meters(s.wall)+'. Beacon height 1.80 m.',
        coverage:s.lens+' mm on 36 mm, 16:9. Move from −'+meters(s.travel/2)+' to +'+meters(s.travel/2)+' and back in 2 s. '+note+'.'}};
  }
  if(key==='platefit'){
    const [x,,z]=placement.point;
    const edge=s.edge==='none'?'No mask':s.edge+' mask to edge at '+s.cut+'%';
    const shadow=(s.sun+180)%360;
    return {caption:'Estimated floor contact',cue:fixed(x)+' m on camera X · '+fixed(-z)+' m forward. Shadow points '+shadow+'° from +Z toward +X.',
      facts:{plate:'Assume '+s.lens+' mm on 36 mm, 16:9. Eye '+meters(s.height)+'. Horizon '+s.horizon+'% from top. Beacon height 1.80 m.',
        ground:'Foot at ('+s.x+'%, '+s.y+'%) from top left. '+fixed(x)+' m on X, '+fixed(z)+' m on Z. '+edge+'. Shadow '+shadow+'° from +Z toward +X, '+s.bounce+' bounce.'}};
  }
  if(key==='lowmesh'){
    const n=scene.count,other=triangles(draft(key,{...s,level:s.level==='hero'?'lod':'hero'},placement));
    const [hero,lod]=s.level==='hero'?[n,other]:[other,n];
    const pass=n<=s.budget;
    return {warn:!pass,caption:n+' triangles · '+(pass?'inside target':(n-s.budget)+' over target'),
      cue:'Near '+hero+' · Far '+lod+' · '+Math.round(100*(1-lod/hero))+'% fewer triangles. Compare the cap and outriggers.',
      facts:{outline:'Beacon 1.80 m. Protect the cap and outriggers at '+meters(s.range)+' and '+meters(s.far)+'. Target '+s.budget+' triangles for '+(s.level==='hero'?'near':'far')+' mesh. Actual '+n+'.',
        lod:'Reduce '+s.sides+' sides to '+Math.max(4,Number(s.sides)/2)+'. Drop seams and side panels. '+hero+' → '+lod+' triangles. Compare at '+meters(s.far)+'.'}};
  }
  const label=name=>sets[key].fields.find(f=>f.name===name).options[s[name]];
  return {caption:label('form')+' · '+label('finish'),cue:'Check “'+label('variation')+'” on '+label('exception').toLowerCase()+' with signs on and off.',
    facts:{kit:'Use '+label('form').toLowerCase()+' and '+label('finish').toLowerCase()+' on beacon, service bay and skyline. Space the bays '+s.pitch+' m apart.',
      break:label('exception')+' only — '+label('variation').toLowerCase()+'. Read it from both ends of the camera move with the signs off.'}};
}

export function rehearse(key,values){
  const settings=controls(key,values);
  if(key==='lowmesh')check(settings.far>settings.range,'The far camera must be beyond the near camera.');
  const placement=key==='platefit'?contact(settings):null;
  const scene=draft(key,settings,placement);
  scene.count=triangles(scene);
  return {ok:true,key,settings,placement,scene,...describe(key,settings,scene,placement)};
}

// Suggestions change the open controls only when the creator asks.
// Never let a cost target silently change the exported level of detail.
export function improvements({key,settings:s,scene}){
  const options=[];
  if(key==='vstage'){
    const w=wallCoverage(s);
    if(w.pass)return options;
    const minLens=Math.ceil(Math.max(s.wall*36/Math.max(1,s.width-s.travel),s.wall*filmHeight/(2*(s.roof-s.height))));
    if(minLens<=85&&wallCoverage({...s,lens:minLens}).pass){
      options.push({label:'Try '+minLens+' mm',hint:'Keep the wall and move. A longer lens crops the view.',values:{lens:minLens}});
    }
    const travel=Math.floor(s.width-s.wall*aperture/s.lens);
    if(travel>=0&&travel<s.travel&&wallCoverage({...s,travel}).pass){
      options.push({label:'Limit travel to '+travel+' cm',hint:'Keep the wall and lens. The shorter move reveals less of the set.',values:{travel}});
    }
    if(w.needWidth<=3200&&w.needHeight<=1000){
      options.push({label:'Try a larger wall',hint:'Keep the lens and move. Increase only the short dimensions, with no extra margin.',
        values:{width:Math.max(s.width,w.needWidth),roof:Math.max(s.roof,w.needHeight)}});
    }
  }
  if(key==='lowmesh'&&scene.count>s.budget){
    const fitting=[];
    for(const sides of ['6','8','12','16'])for(const level of ['hero','lod']){
      const count=triangles(draft(key,{...s,level,sides}));
      if(count<=s.budget)fitting.push({count,sides,level});
    }
    const best=fitting.sort((a,b)=>b.count-a.count||Number(b.sides===s.sides)-Number(a.sides===s.sides))[0];
    if(best){
      const {count,level,sides}=best;
      options.push({label:'Try '+count+' triangles',hint:'Use the '+(level==='hero'?'near':'far')+' mesh from a '+sides+'-sided body. Compare its outline before keeping it.',values:{level,sides}});
    }
  }
  return options;
}
