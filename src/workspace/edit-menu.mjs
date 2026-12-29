import {studies,verify as ruleTrial} from '../rule-lab/checks.mjs';
import {sheets,verify as motionTrial} from '../exposure/sheets.mjs';
import {sets,improvements,rehearse} from '../set-lab/plan.mjs';
import {StudioError} from '../studio-fields.mjs';
import {preciseJob,requiredEdit} from './precise.mjs';

// Proposals contain control patches, never script or generated instructions.
// Rehearse every change locally before including it in the agent's menu.
export function trialFor(key,settings){
  const verify=Object.hasOwn(studies,key)?ruleTrial:Object.hasOwn(sheets,key)?motionTrial:rehearse;
  const trial=verify(key,settings);
  if(!trial.ok)throw new Error('No playable route.');
  return trial;
}

function ideas(key,current){
  const v=current.settings,options=[];
  const add=(label,patch)=>options.push({label,patch});
  function adjust(name,label,amount=1,unit=''){
    for(const value of [v[name]-amount,v[name]+amount])add(label+' '+value+unit,{[name]:value});
  }
  function cycle(name){
    const field=(sheets[key]??sets[key]).fields.find(f=>f.name===name);
    for(const [value,title] of Object.entries(field.options))if(value!==v[name])add(field.label+' → '+title,{[name]:value});
  }
  const time=()=>v.total+' frames at '+v.fps+' fps';
  let start,question;
  if(key==='toonacting'){
    start=time()+'. Anticipation '+v.first+', accent '+v.second+', anchor '+v.anchor+'.';
    question='Give the cartoon reaction more punch while keeping the planted point steady.';
    adjust('first','Anticipation',2,'f');adjust('second','Accent',1,'f');cycle('anchor');
  }else if(key==='animecut'){
    start=time()+'. Hold '+v.first+', burst '+v.second+', budget '+v.drawings+' drawings.';
    question='Make the action burst read more clearly without increasing the drawing budget.';
    adjust('first','Opening hold',2,'f');adjust('second','Motion burst',2,'f');adjust('drawings','Drawing budget');cycle('side');
  }else if(key==='featurepose'){
    start=time()+'. Eyes lead by '+v.first+' frames. Weight shift '+v.second+' frames.';
    question='Show the decision in the eyes before the weight shift, with a quiet settle.';
    adjust('first','Eye lead',1,'f');adjust('second','Weight shift',2,'f');cycle('side');
  }else if(key==='claytake'){
    start=time()+'. '+v.poses+' positions over '+v.travel+' mm. Eyes swap at '+v.replaceAt+'.';
    question='Give the puppet more weight and leave enough room to swap the eyes.';
    adjust('poses','Positions');adjust('travel','Travel',3,' mm');adjust('replaceAt','Eye swap at position');
  }else if(key==='paperjoint'){
    start=time()+'. Cross at '+v.cross+', return at '+v.back+'. '+v.front+' hand in front.';
    question='Let us read the handoff before the paper layers change order.';
    adjust('cross','First crossing frame',2);adjust('back','Return frame',2);cycle('front');
  }else if(key==='spritegrid'){
    start=time()+'. '+v.width+' × '+v.height+' pixels. Pivot ('+v.x+', '+v.y+'), rest '+v.first+', wave '+v.second+'.';
    question='Make the wave quick to read at game size and keep the character rooted.';
    adjust('first','Rest',1,'f');adjust('second','Wave',2,'f');adjust('y','Pivot row');
  }else if(key==='titlemove'){
    start=time()+'. Entrance '+v.first+'f, exit '+v.out+'f, '+(v.total-v.first-v.out)+'f to read. Position '+v.layout+'.';
    question='Allow a longer uninterrupted read without making the whole shot longer.';
    adjust('first','Entrance',2,'f');adjust('out','Exit',2,'f');cycle('layout');
  }else if(key==='puzzle'){
    const n=v.initial.length,least=current.stats[2][1];
    start=n+' lights. '+v.wiring.split(' ').length+' switches. Minimum presses '+least+'.';
    question='Make the first puzzle easier to learn while keeping at least one deliberate move.';
    const flip=(bits,i)=>bits.slice(0,i)+(bits[i]==='0'?'1':'0')+bits.slice(i+1);
    for(let i=0;i<n;i++)add('Toggle starting light '+(i+1),{initial:flip(v.initial,i)});
    for(let i=0;i<n;i++)add('Invert light '+(i+1)+' in start and goal',{initial:flip(v.initial,i),target:flip(v.target,i)});
  }else if(key==='tactics'){
    start=v.width+' × '+v.height+' board. Movement '+v.budget+'. Danger '+v.warning+'. '+current.title+'.';
    question='Give a new player a safer first move while preserving a risky alternative.';
    adjust('budget','Move points');
    for(const cell of [v.route,v.other,v.start])add('Danger at '+cell,{warning:cell});
    add('Remove blocked tiles',{blocked:''});
    adjust('width','Columns');
  }else if(key==='squad'){
    start=v.units+' units, '+v.lanes+' lanes. Recall unit '+v.recall+' after '+v.crossed+' cross. Delay '+v.delay+' ticks.';
    question='Leave enough time to notice a recall without stopping the rest of the squad.';
    adjust('delay','Gate closure in ticks');adjust('crossed','Units already across');adjust('lanes','Open lanes');adjust('recall','Recall unit');
  }else if(key==='survival'){
    start='Start with '+v.stock+' units. Purchase costs '+v.price+' after leg '+v.stop+'. '+current.title+'.';
    question='Keep the return possible and make the optional purchase a meaningful choice.';
    adjust('stock','Starting stock');adjust('price','Price');adjust('stop','Legs before purchase');
    let debt=0,stock=0;
    for(const [i,cost] of v.costs.split(/ +/u).entries()){
      if(i===v.stop){debt+=v.price;stock=Math.max(stock,debt);}
      debt+=Number(cost);
      stock=Math.max(stock,debt);
    }
    if(stock>v.stock+1)add('Starting stock '+stock,{stock});
  }else if(key==='runmap'){
    start=v.rooms+' rooms. Seed '+v.seed+'. Detour in room '+current.stats[2][1]+'.';
    question='Make the optional detour worth noticing on a short run.';
    adjust('rooms','Rooms');adjust('seed','Map seed');adjust('seed','Map seed',10);
  }else if(key==='racing'){
    start=v.gates+' gates. Laps '+current.stats[0][1]+', ignored '+current.stats[1][1]+', resets '+current.stats[2][1]+'.';
    question='Teach checkpoint order and make a missed gate easy to understand.';
    adjust('gates','Gates per lap');
    add('Try the first two gates in order',{events:'A B'});
    add('Test missing the first gate',{events:'B A B'});
    add('Test a reverse crossing',{events:'A -A B'});
    add('Test a reset after gate A',{events:'A R B'});
  }else if(key==='lowmesh'){
    start=(v.level==='hero'?'Near':'Far')+' mesh from '+v.sides+' sides. '+current.scene.count+' triangles. Target '+v.budget+'.';
    question='Preserve as much shape detail as possible while meeting the triangle target.';
    for(const sides of ['6','8','12','16'])for(const level of ['hero','lod']){
      add((level==='hero'?'Near':'Far')+' from '+sides+' sides',{sides,level});
    }
  }else if(key==='vstage'){
    start=v.lens+' mm lens. Travel '+v.travel+' cm. Wall '+v.width+' × '+v.roof+' cm. '+current.caption+'.';
    question='Keep the wall in frame for the whole move and protect as much camera travel as possible.';
    for(const {label,values} of improvements(current)){
      add(values.width&&values.roof?'Wall '+values.width+' × '+values.roof+' cm':label,values);
    }
    adjust('lens','Lens',5,' mm');adjust('travel','Travel',50,' cm');adjust('width','Wall width',200,' cm');
  }else if(key==='platefit'){
    start=v.lens+' mm lens. Eye '+v.height+' cm. Horizon '+v.horizon+'%. Ground contact '+v.x+'% across, '+v.y+'% down.';
    question='Try a grounded foreground placement. I will check contact against the photo on my device.';
    adjust('y','Contact from top',5,'%');adjust('x','Contact from left',10,'%');adjust('lens','Lens',5,' mm');adjust('horizon','Horizon from top',4,'%');
  }else if(key==='futurekit'){
    start='Motif '+v.form+', '+v.finish+' surface, '+v.light+' light. Exception on '+v.exception+' ('+v.variation+').';
    question='Make the destination stand out through shape, even when the signs are off.';
    cycle('form');cycle('exception');cycle('variation');cycle('light');
  }
  if(Object.hasOwn(sheets,key)){
    adjust('total','Total frames',4);adjust('fps','Frames per second',4);
  }
  return {start,options,question};
}

function effect(key,trial){
  if(key==='lowmesh')return trial.scene.count+' triangles total, '+(trial.warn?'over target':'fits');
  if(key==='vstage')return trial.warn?'edge exposed':'covered';
  if(key==='survival'||key==='tactics')return trial.title;
  if(key==='runmap')return 'detour in room '+trial.stats[2][1];
  if(key==='racing')return 'ignored '+trial.stats[1][1];
  if(key==='puzzle')return 'min presses '+trial.stats[2][1];
  if(key==='titlemove'){
    const s=trial.settings;
    return (s.total-s.first-s.out)+'f to read';
  }
}

// A requirement narrows the proposal *before* the model gets a turn.
// Only the editor's own simulation, never prose from the agent, can pass.
function requirements(key,original){
  const v=original.settings;
  const rules=[];
  const rule=(label,pass)=>rules.push({label,pass});
  if(Object.hasOwn(sheets,key)){
    rule('same duration and frame rate',s=>s.total===v.total&&s.fps===v.fps);
    rule('more time at the same frame rate',s=>s.total>v.total&&s.fps===v.fps);
  }
  switch(key){
    case 'toonacting':
      rule('longer anticipation, same anchor',s=>s.first>v.first&&s.anchor===v.anchor);
      rule('faster accent, same anchor',s=>s.second<v.second&&s.anchor===v.anchor);
      break;
    case 'animecut':
      rule('longer hold, same drawing budget',s=>s.first>v.first&&s.drawings===v.drawings);
      rule('shorter burst, same drawing budget',s=>s.second<v.second&&s.drawings===v.drawings);
      break;
    case 'featurepose':
      rule('eyes lead for longer',s=>s.first>v.first);
      rule('slower weight shift',s=>s.second>v.second);
      break;
    case 'claytake':
      rule('more poses for the same travel',s=>s.poses>v.poses&&s.travel===v.travel);
      rule('later eye swap',s=>s.replaceAt>v.replaceAt);
      break;
    case 'paperjoint':
      rule('later first crossing',s=>s.cross>v.cross);
      rule('more time between crossings',s=>s.back-s.cross>v.back-v.cross);
      break;
    case 'spritegrid':
      rule('faster wave, same pivot',s=>s.second<v.second&&s.x===v.x&&s.y===v.y);
      rule('longer rest',s=>s.first>v.first);
      break;
    case 'titlemove':
      rule('more reading time, same length',s=>s.total===v.total&&s.fps===v.fps&&s.first+s.out<v.first+v.out);
      rule('same read time, new layout',s=>s.layout!==v.layout&&s.total-s.first-s.out===v.total-v.first-v.out&&s.fps===v.fps);
      break;
    case 'puzzle':
      rule('fewer presses, at least one',(_,t)=>t.stats[2][1]>=1&&t.stats[2][1]<original.stats[2][1]);
      rule('same fewest presses',(_,t)=>t.stats[2][1]===original.stats[2][1]);
      rule('more presses to solve',(_,t)=>t.stats[2][1]>original.stats[2][1]);
      break;
    case 'tactics':
      rule('both moves within budget',(_,t)=>t.paths.every(s=>s.allowed));
      rule('one safe move and one exposed',(_,t)=>t.paths.every(s=>s.allowed)&&t.paths[0].risk!==t.paths[1].risk);
      rule('a safe move at the same cost limit',(s,t)=>s.budget===v.budget&&t.paths.some(p=>p.allowed&&!p.risk));
      break;
    case 'squad':
      rule('same team and one recall',(s,t)=>s.units===v.units&&t.stats[2][1]===1);
      rule('later gate closure',s=>s.delay>v.delay);
      break;
    case 'survival': {
      const home=t=>t.timeline.every(run=>run.state.every(point=>point.amount>=0));
      rule('both routes get home',(_,t)=>home(t));
      rule('both get home, change only stock',(s,t)=>s.stock!==v.stock&&s.stop===v.stop&&s.price===v.price&&home(t));
      rule('both get home at the same stock',(s,t)=>s.stock===v.stock&&home(t));
      break;
    }
    case 'runmap':
      rule('earlier detour',(_,t)=>t.stats[2][1]<original.stats[2][1]);
      rule('later detour',(_,t)=>t.stats[2][1]>original.stats[2][1]);
      rule('same room count, new seed',s=>s.rooms===v.rooms&&s.seed!==v.seed);
      break;
    case 'racing':
      rule('no ignored crossings',(_,t)=>t.stats[1][1]===0);
      rule('a reset at the same gate count',(s,t)=>s.gates===v.gates&&t.stats[2][1]>0);
      rule('one or more rejected crossings',(_,t)=>t.stats[1][1]>0);
      break;
    case 'lowmesh':
      rule('within triangle target',(_,t)=>t.scene.count<=v.budget);
      rule('fewer triangles, same range',(s,t)=>s.level===v.level&&t.scene.count<original.scene.count);
      rule('more detail within target',(_,t)=>t.scene.count>original.scene.count&&t.scene.count<=v.budget);
      break;
    case 'vstage':
      rule('wall covers the move',(_,t)=>!t.warn);
      rule('tighter lens, full move covered',(s,t)=>s.lens>v.lens&&s.travel===v.travel&&!t.warn);
      rule('same lens, full coverage',(s,t)=>s.lens===v.lens&&!t.warn);
      break;
    case 'platefit':
      rule('same lens and horizon',s=>s.lens===v.lens&&s.horizon===v.horizon);
      rule('same contact point',s=>s.x===v.x&&s.y===v.y);
      rule('lower contact point',s=>s.y>v.y);
      break;
    case 'futurekit':
      rule('same surface and light',s=>s.finish===v.finish&&s.light===v.light);
      rule('same motif, new exception',s=>s.form===v.form&&s.exception!==v.exception);
      rule('same motif, new light',s=>s.form===v.form&&s.light!==v.light);
      break;
  }
  return rules;
}

// A focus is a set of real controls, not text supplied by a model.
// A change that moves two controls is offered under its own joint label.
export function focusChoices(key,original,actions){
  const def=studies[key]??sheets[key]??sets[key];
  const groups=new Map();
  for(const {text,patch} of actions){
    const fields=def.fields.filter(f=>Object.hasOwn(patch,f.name)&&patch[f.name]!==original[f.name]);
    const id=fields.map(f=>f.name).join('+');
    if(!id)continue;
    const choice=groups.get(id)??{id,label:fields.map(f=>f.label).join(' + '),items:[]};
    choice.items.push(text);
    groups.set(id,choice);
  }
  return [...groups.values()].map(({id,label,items})=>({
    id,label,menu:items.map((text,index)=>(index+1)+'. '+text).join(' | ')
  }));
}

export function meetsGoal(key,original,need,trial){
  if(!requiredEdit(need))return true;
  return requirements(key,original).some(({label,pass})=>
    need.start.startsWith('Require '+label+'. ')&&pass(trial.settings,trial));
}

function offer(current,list,label){
  const start=(label?'Require '+label+'. ':'')+current;
  const actions=[];
  for(const {text,patch} of list){
    if(actions.length>=7)break;
    const code=String(actions.length+1);
    if(text.length<=90&&actions.every(row=>row.text!==text)&&
      [...actions.map(a=>a.text),text].join(' | ').length+3*(actions.length+1)<=380)actions.push({code,text,patch});
  }
  const menu=actions.map(({code,text})=>code+'. '+text).join(' | ');
  const need={type:'edit',start,menu};
  return preciseJob(need)?{label,need,actions}:null;
}

// A creator's drawings don't depend on the example actor, puppet rig
// or title treatment. Limit proposals to exposure, clock and pivot edits.
function privateTiming(key,trial,plan){
  if(!Object.hasOwn(sheets,key))throw new StudioError('Choose a motion sheet.');
  const v=trial.settings;
  const allowed=new Set(['first','second','total','fps','out','back','cross','poses','drawings','y']);
  const subject={
    toonacting:'Can we make the accent land more clearly while keeping a readable reaction?',
    animecut:'Improve the burst timing without changing the duration.',
    featurepose:'Give the change of direction time to register before the settle.',
    claytake:'Find a smoother pose rhythm without making the take longer.',
    paperjoint:'Give the middle pass a clear pause before the return.',
    spritegrid:'Make the loop easier to read at game size without losing the pivot.',
    titlemove:'Allow more time to read the title without changing the shot length.'
  };
  const names=trial.phases.map(p=>p.name+' '+(p.end-p.start)+'f');
  const timing=key==='claytake'?v.poses+' positions':names.join(', ');
  const extra=key==='animecut'?', burst slots '+(v.drawings-3):key==='spritegrid'?', pivot '+v.x+'/'+v.y:'';
  const start='Private drawings. '+v.total+'f at '+v.fps+' fps. '+timing+extra+'.';
  const options=plan.options.filter(o=>Object.keys(o.patch).every(f=>allowed.has(f))).map(o=>
    o.patch.drawings?{...o,label:'Burst exposures '+(o.patch.drawings-3)}:o);
  return {start,options,question:subject[key]+' I will check the drawings.'};
}

export function editMenu(key,settings,drawn=false){
  let original;
  try{original=trialFor(key,settings);}
  catch{throw new StudioError('Choose valid starting controls before asking for an edit.');}
  const standard=ideas(key,original);
  const {start,options,question}=drawn?privateTiming(key,original,standard):standard;
  const unique=new Set([JSON.stringify(original.settings)]),list=[];
  for(const {label,patch} of options){
    let trial;
    try{trial=trialFor(key,{...original.settings,...patch});}
    catch{continue;}
    const signature=JSON.stringify(trial.settings);
    if(unique.has(signature))continue;
    unique.add(signature);
    const result=effect(key,trial),text=result?label+' · '+result:label;
    list.push({text,patch,trial});
  }
  const open=offer(start,list,'');
  if(!open)throw new StudioError('No compatible edit is available for these settings. Try another starting point.');
  const variants=requirements(key,original).map(({label,pass})=>
    offer(start,list.filter(({trial})=>pass(trial.settings,trial)),label)).filter(Boolean);
  return {...open,original:original.settings,question,variants};
}
