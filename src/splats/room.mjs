import {layout,empty} from '../rooms/plan.mjs';
import {StudioError} from '../studio-fields.mjs';
import {levelOf,onLevel,levelLabel} from './storeys.mjs';
import {lengthOf} from './survey.mjs';

// Split at each ride, even if the camera returns to a floor it visited
// earlier. A room draft must not teleport from one landing to another.
export function floorRuns(plan){
  const runs=[];
  for(let start=0;start<plan.stops.length;){
    const m=levelOf(plan.stops[start]);
    let end=start;
    while(end+1<plan.stops.length&&levelOf(plan.stops[end+1])===m)end++;
    const walls=onLevel(plan.walls,m);
    if(walls.length)runs.push({start,end,m,walls,label:levelLabel(m)+' · '+
      (end===start?'Stop '+(start+1):'Stops '+(start+1)+'–'+(end+1))});
    start=end+1;
  }
  return runs;
}

// Only join two adjacent, collinear jambs that match a survey opening.
// Other gaps remain gaps. Door and wall heights are editable estimates.
function opening(a,b){
  if(!b)return;
  const [x,y,i,j]=a,[k,l,s,t]=b;
  const width=Math.hypot(i-k,j-l);
  if(![.9,1.1,1.6].some(w=>Math.abs(w-width)<.002))return;
  const length=Math.hypot(s-x,t-y);
  if(Math.abs(length-lengthOf(a)-width-lengthOf(b))>.0001)return;
  const cross=(p,q)=>Math.abs((p-x)*(t-y)-(q-y)*(s-x))/length;
  if(cross(i,j)>.003||cross(k,l)>.003)return;
  return {width,center:lengthOf(a)+width/2};
}
export function roomFromScan(plan,start,{height=2.4,footprint}={}){
  const run=floorRuns(plan).find(row=>row.start===start);
  if(!run)throw Error('Select a continuous floor with at least one player wall.');
  const {walls:lines,label,end}=run;
  const walls=[];
  for(let i=0;i<lines.length;i++){
    const a=lines[i].slice(0,2),door=opening(lines[i],lines[i+1]);
    const id=walls.length+1;
    if(!door&&lengthOf(lines[i])<.25)throw Error('Extend wall '+(i+1)+' to at least 25 cm in the scan before opening Rooms.');
    if(door)i++;
    walls.push({id:'wall-'+id,a,b:lines[i].slice(2,4),height,thickness:.1,finish:'lime',
      openings:door?[{id:'door-'+id,kind:'door',height:2.1,sill:0,...door}]:[]});
  }
  const stops=plan.stops.slice(start,end+1);
  if(stops.some(p=>p.height>5||Math.max(Math.abs(p.east),Math.abs(p.north))>500))
    throw Error('Keep marks within 500 m of centre and eye heights up to 5 m to use Rooms.');
  const x=walls.flatMap(w=>[w.a[0],w.b[0]]).concat((footprint??stops).map(p=>p.east));
  const z=walls.flatMap(w=>[w.a[1],w.b[1]]).concat((footprint??stops).map(p=>p.north));
  const lo=a=>Math.max(-500,Math.min(...a)-1),hi=a=>Math.min(500,Math.max(...a)+1);
  const points=[[lo(x),lo(z)],[hi(x),lo(z)],[hi(x),hi(z)],[lo(x),hi(z)]];
  const floor={id:'floor-1',points,height,finish:'stone',roof:false};
  const result=layout({...empty(),name:'Scanned floor',basis:'inferred',
    source:'Player walls and stops from one scan floor. Rectangular floor, '+height+' m walls and any door heights are estimates.',
    walls,floors:[floor],start:stops[0],stops});
  return {label,plan:result,doors:walls.filter(w=>w.openings.length).length};
}

const identifier=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
export function scanDraft(store,p,key,query){
  if(!query.has('scan'))return null;
  const id=query.get('scan'),approval=query.get('review'),stop=query.get('stop');
  if(key!=='design'||query.size!==3||!identifier.test(id)||!identifier.test(approval)||!/^[0-7]$/u.test(stop))
    throw new StudioError('Open the floor from a reviewed scan.',400);
  const take=store.captures.open(p,id),note=store.captures.notes(p,id)[0];
  if(note?.id!==approval||note.decision!=='approve')
    throw new StudioError('Reopen the scan to check its current picture approval.',409);
  store.captures.source(p,take.key,take.stamp);
  try{
    const room=roomFromScan(take.plan,Number(stop));
    return {...room,version:take.version,link:'/studio/projects/'+p+'/splats/'+id,
      search:'?scan='+id+'&review='+approval+'&stop='+stop};
  }catch(error){throw new StudioError(error.message,400);}
}
