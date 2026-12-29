// Coordinates and frame indices start at zero. A phase owns [start, end).
// Actor notes and private source text are never rendered onto a picture.
import {screens} from '../light-table/sequence.mjs';

const number=(name,label,value,min,max)=>({name,label,value,min,max});
const choice=(name,label,value,options)=>({name,label,value,options});
const words=(name,label,value,length)=>({name,label,value,length});
const rate=number('fps','Frames per second',24,1,60);
const total=value=>number('total','Total frames',value,3,240);
const size=choice('screen','Frame shape','wide',Object.fromEntries(Object.entries(screens).map(([k,[name]])=>[k,name])));
const side=choice('side','Leading side','left',{left:'Screen left',right:'Screen right'});
const motion=(title,help,count,fields,plan)=>({title,help,fields:[total(count),rate,...fields,size],plan});

export const sheets={
  toonacting:motion('Land a cartoon reaction',
    'Choose a point to keep still through the stretch. Spend the remaining frames on the reaction.',18,[
      number('first','Anticipation',6,1,238),number('second','Accent',2,1,238),
      choice('anchor','Fixed point','elbow',{elbow:'Elbow on the counter',chin:'Chin on the counter',heel:'Planted heel'}),
      words('thought','Thought before the move','Wait for the surprise',72)
    ],cartoon),
  animecut:motion('Budget an anime cut',
    'The body holds. The eyes change once. Give the remaining drawings to a moving scarf, then reuse its last drawing.',36,[
      number('first','Opening hold',12,1,238),number('second','Motion burst',12,2,238),
      number('drawings','Drawing budget',6,5,21),side
    ],anime),
  featurepose:motion('Block a change of mind',
    'Give the eyes a head start. Shift the weight over the planted foot before a delayed settle.',24,[
      number('first','Eye lead',4,1,238),number('second','Weight shift',12,1,238),side,
      words('thought','Silent decision','Hesitate, then pull back',72)
    ],feature),
  claytake:motion('Mark a stop-motion take',
    'Lay out the positions of the puppet. The tick marks show travel in millimeters. Pick the pose where you will swap the eyes.',8,[
      number('poses','Positions',4,3,12),number('travel','Travel in mm',12,1,240),
      number('replaceAt','Eye swap at position',3,2,12)
    ],puppet),
  paperjoint:motion('Time a cutout handoff',
    'Choose which forearm passes in front. Change the two crossing frames to see the paper layers trade places.',24,[
      number('cross','First crossing frame',12,1,238),number('back','Return to original order',20,2,239),
      choice('front','Front at the crossing','right',{right:'Screen right hand',left:'Screen left hand'})
    ],paper),
  spritegrid:motion('Pin a pixel sprite',
    'Place the fixed pivot inside a sprite cell. Frames center the chosen pixel. The crosshair and checkerboard stay out of exports.',16,[
      number('width','Cell width',16,16,64),number('height','Cell height',20,20,64),
      number('x','Pivot column',7,0,63),number('y','Pivot row',18,0,63),
      number('first','Rest',4,1,238),number('second','Wave',8,1,238)
    ],pixel),
  titlemove:motion('Give a title room to read',
    'Enter the words exactly as they should appear. Adjust the entrance and exit to reserve an uninterrupted reading window.',48,[
      words('text','Title text','FIRST LIGHT',52),
      number('first','Entrance',6,0,239),number('out','Exit',6,0,239),
      choice('layout','Text position','center',{high:'Upper third',center:'Center',low:'Lower third'}),
      choice('preset','Treatment','night',{night:'Night sky',paper:'Black on cream',glass:'White on transparent'})
    ],title)
};

export function initial(key){
  return Object.fromEntries(sheets[key].fields.map(field=>[field.name,field.value]));
}

function check(ok,message){if(!ok)throw new Error(message)}
function read(field,value){
  const {label,options,min,max,length}=field;
  if(options)check(typeof value==='string'&&Object.hasOwn(options,value),'Choose '+label+'.');
  else if(length)check(typeof value==='string'&&value.length>0&&value.length<=length&&value.isWellFormed()&&
    value===value.trim().replace(/\s+/gu,' ')&&!/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value)&&/\S/u.test(value),
    label+' needs one line, single spaces and up to '+length+' characters.');
  else check(Number.isInteger(value)&&value>=min&&value<=max,label+' must be a whole number from '+min+' to '+max+'.');
  return value;
}

export function verify(key,settings){
  check(Object.hasOwn(sheets,key),'Open a motion assignment.');
  const {fields,plan}=sheets[key];
  check(settings&&typeof settings==='object'&&!Array.isArray(settings)&&Object.keys(settings).length===fields.length&&
    fields.every(f=>Object.hasOwn(settings,f.name)),'Use the complete set of controls for this shot.');
  const s=Object.fromEntries(fields.map(f=>[f.name,read(f,settings[f.name])]));
  const {total,fps}=s;
  const phases=[],cells=[];
  function add(name,frames,steps=Math.min(frames,16),note='',mm){
    const start=phases.at(-1)?.end??0;
    if(frames===0)return;
    check(Number.isInteger(frames)&&frames>0&&start+frames<=total,'The phases need to fit inside the shot.');
    const phase=phases.length;
    phases.push({name,start,end:start+frames,note,mm});
    const count=Math.min(steps,frames);
    for(let i=0;i<count;i++){
      const from=start+Math.floor(i*frames/count);
      const end=start+Math.floor((i+1)*frames/count);
      cells.push({phase,index:i,count,start:from,end});
    }
  }
  const {facts,cue}=plan(s,add);
  check(phases.at(-1)?.end===total&&cells.length<=48,'Check the shot length.');
  return {ok:true,settings:s,phases,cells,cue,facts,seconds:total/fps};
}

function remaining({total,first,second}){
  const rest=total-first-second;
  check(rest>=1,'Shorten the first two parts to leave at least one frame at the end.');
  return rest;
}

const clock=s=>s.total+' frames at '+s.fps+' fps';
const span=(from,to)=>from===to-1?'f'+from:'f'+from+'–'+(to-1);
function cartoon(s,add){
  const recovery=remaining(s);
  const point={elbow:'Elbow on the counter',chin:'Chin on the counter',heel:'Planted heel'}[s.anchor];
  add('Anticipate',s.first);
  add('Stretch',s.second);
  add('React',recovery,Math.min(4,recovery));
  return {cue:point+' stays fixed for the whole move.',
    facts:{setup:'Intention — '+s.thought+'. Fixed point — '+point+'.',
      hold:clock(s)+'. Anticipation '+s.first+', accent '+s.second+', reaction '+recovery+'. Hold through frame '+(s.total-1)+'.'}};
}
function anime(s,add){
  const freeze=remaining(s),count=s.drawings-3,stop=s.first+s.second;
  check(count<=s.second,'Use at most one new scarf drawing per burst frame. Lower the budget or extend the burst.');
  add('Hold',s.first,1,'Body 1 · Eyes 1 · Scarf 1');
  add('Burst',s.second,count,'Body 1 · Eyes 2 · Scarf 1–'+count);
  add('Freeze',freeze,1,'Body 1 · Eyes 2 · Scarf '+count);
  return {cue:'1 body + 2 eyes + '+count+' scarf = '+s.drawings+' drawings.',
    facts:{cells:clock(s)+'. Body held. Eyes switch at f'+s.first+'. '+count+' scarf drawings on '+span(s.first,stop)+'. Reuse first before and last after. '+s.drawings+' unique drawings.',
      accent:'Look '+s.side+' on f'+s.first+'. Hold the last drawing on '+span(stop,s.total)+'.'}};
}
function feature(s,add){
  const rest=remaining(s);
  add('Look',s.first);
  add('Shift',s.second);
  add('Settle',rest);
  return {cue:'The screen '+s.side+' foot carries the weight.',
    facts:{weight:clock(s)+'. '+s.thought+' · Lead with the eyes for '+s.first+' frames. Shift onto the planted screen '+s.side+' foot over '+s.second+'.',
      settle:'Let the upper body settle over the last '+rest+' frames, '+span(s.total-rest,s.total)+'.'}};
}
function puppet(s,add){
  check(s.poses<=s.total,'Give every position at least one frame.');
  check(s.replaceAt<=s.poses,'Choose a swap position in the take.');
  check(s.travel>=s.poses-1,'Allow at least one millimeter of travel between consecutive positions.');
  const marks=[],holds=[];
  let start=0,swap;
  for(let i=0;i<s.poses;i++){
    const t=i/(s.poses-1);
    const value=i+Math.round((s.travel-s.poses+1)*t*t*(3-2*t));
    const end=Math.floor((i+1)*s.total/s.poses);
    if(i+1===s.replaceAt)swap=start;
    marks.push(value);holds.push(end-start);
    add('Pose '+(i+1),end-start,1,value+' mm · '+(i+1>=s.replaceAt?'Eyes B':'Eyes A'),value);
    start=end;
  }
  return {cue:'Pause before frame '+swap+'. Change to eyes B at '+marks[s.replaceAt-1]+' mm.',
    facts:{increments:clock(s)+'. Positions in mm — '+marks.join(', ')+'. Holds — '+holds.join(', ')+'. Swap to eyes B at position '+s.replaceAt+'.',
      pickup:'After f'+(swap-1)+' at '+marks[s.replaceAt-2]+' mm, set position '+s.replaceAt+' at '+marks[s.replaceAt-1]+' mm. Eyes B start at f'+swap+'.'}};
}
function paper(s,add){
  check(s.cross<s.back&&s.back<s.total,'Place the return after the crossing and before the last frame ends.');
  const other=s.front==='left'?'right':'left';
  add('Reach',s.cross);
  add('Pass',s.back-s.cross);
  add('Return',s.total-s.back);
  return {cue:'Screen '+s.front+' hand in front on '+span(s.cross,s.back)+'.',
    facts:{parts:'Paper puppet with torso root, two hinged arms and a string. Screen '+other+' hand starts in front.',
      swap:clock(s)+'. Put the screen '+s.front+' hand in front at f'+s.cross+'. Restore the '+other+' hand at f'+s.back+'.'}};
}
function pixel(s,add){
  const rest=remaining(s);
  check(s.x<s.width&&s.y<s.height,'Keep the pivot inside the cell. Columns and rows start at zero.');
  add('Ready',s.first,1);add('Wave',s.second,5);add('Return',rest,1);
  return {cue:'Pivot ('+s.x+', '+s.y+') from top left. Compare the boot on the first and last cells.',
    facts:{grid:s.width+' × '+s.height+' pixels. Top left is (0, 0). Use pivot ('+s.x+', '+s.y+') on every cell.',
      loop:clock(s)+'. Rest '+s.first+', wave '+s.second+', return '+rest+'. Keep the planted boot fixed on the last-to-first join.'}};
}
function title(s,add){
  const hold=s.total-s.first-s.out,exit=s.total-s.out;
  check(hold>=1,'Shorten the entrance or exit to leave at least one fully readable frame.');
  add('Entrance',s.first);
  add('Read',hold,1);
  add('Exit',s.out);
  const label=screens[s.screen][0],kind={high:'upper third',center:'center',low:'lower third'}[s.layout];
  return {cue:'Fully visible on '+span(s.first,exit)+' · '+hold+' frames ('+(hold/s.fps).toFixed(2)+' s).',
    facts:{copy:'Exact title “'+s.text+'” · '+label+', '+kind+'.',
      window:clock(s)+'. Entrance '+s.first+', read '+hold+' ('+span(s.first,exit)+'), exit '+s.out+'. Last frame '+(s.total-1)+'.'}};
}
