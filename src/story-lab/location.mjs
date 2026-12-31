import {StudioError,choice} from '../studio-fields.mjs';
import {practiceSets} from '../rooms/story-sets.mjs';
import {exportPlan} from '../rooms/transfer.mjs';
import {compile,clear,cameraHit,walkingPath} from '../rooms/navigation.mjs';
import {distance} from '../rooms/story-path.mjs';

// The authenticated player, portable file and isolated renderer share these
// installed modules. Project data never selects an import or script path.
export const setModules=['story-path','story-stage','tide-action','tide-time','tide-vessel','world','surface','daylight','geometry','mesh','shell','navigation',
  'furnish','visit-input','visit-plan'];

export const locationSchema=`
  CREATE TABLE IF NOT EXISTS beat_location (
    take TEXT PRIMARY KEY REFERENCES beat_take(id),
    layout TEXT REFERENCES place_layout(id),
    revision INTEGER, stage TEXT NOT NULL CHECK(json_valid(stage)),
    CHECK((layout IS NULL) = (revision IS NULL))
  ) STRICT;
  PRAGMA user_version=161;
`;

export function locationFor(db,take){
  const row=db.prepare('SELECT layout,revision,stage FROM beat_location WHERE take=?').get(take);
  if(!row)return null;
  const set=JSON.parse(row.stage);
  // Earlier takes used the Tide Room as the only built-in layout.
  return {source:row.layout??set.preset??'tide',revision:row.revision,set};
}

export function saveLocation(db,id,location){
  if(location)db.prepare('INSERT INTO beat_location (take,layout,revision,stage) VALUES (?,?,?,?)')
    .run(id,practiceSets.has(location.source)?null:location.source,location.revision,JSON.stringify(location.set));
}

export function locationName({source,revision}){
  return practiceSets.get(source)?.name??'Saved layout v'+revision;
}

export function hasSetGeometry(location){
  const plan=location?.set.plan;
  return Boolean(plan&&(plan.walls.length||plan.floors.length||plan.props.length));
}

export function stageChoices(db,p,selected=''){
  const rows=db.prepare(`SELECT id,revision,json_extract(record,'$.name') AS name,
    json_type(record,'$.daylight') AS sky,json_array_length(record,'$.stops') AS marks FROM place_layout
    WHERE project_id=? AND json_array_length(record,'$.stops')>=3
    ORDER BY (id=?) DESC,rowid DESC LIMIT 100`).all(p,selected);
  const builtIn=Array.from(practiceSets,([id,{name,create}])=>({id,name,marks:create().stops.length}));
  return [...builtIn,...rows.map(({sky,...row})=>sky==='object'?{...row,measured:true}:row)];
}

function markNumber(value,count){
  if(typeof value!=='string'||!/^[1-8]$/u.test(value)||Number(value)>count)
    throw new StudioError('Choose a camera mark saved in this layout.');
  return Number(value);
}
function checkRoute({plan,control,left,right}){
  if(control===1)throw new StudioError('Give the camera an opening move before control.');
  const marks=[control,left,right].map(i=>plan.stops[i-1]);
  if(marks.some((m,i)=>marks.slice(i+1).some(v=>distance(m,v)<1.5)))
    throw new StudioError('Keep the handoff and both choices at least 1.5 metres apart.');
  // Check every continuous segment. An attractive lens path above a table
  // is not necessarily a path that a standing character could follow.
  const model=compile(plan);
  const stops=plan.stops.slice(0,Math.max(control,left,right));
  if(stops.some((m,i)=>cameraHit(model,stops[i-1]??m,m)))
    throw new StudioError('The camera route crosses a wall, roof or prop. Move the mark or use a doorway.');
  const walk=stops.slice(Math.min(control,left,right)-1);
  if(walk.some(m=>!clear(model,m.east,m.north))||walkingPath(model,walk))
    throw new StudioError('Both routes need standing room. Move a mark or clear the doorway.');
}

// Store only the exported shape and the directed marks. Never take a plan,
// place name, tracing image, survey note or photo model from the form.
export function directLocation(rooms,p,input){
  const {source,light,event='none',...selection}=input;
  if(source==='none'&&Object.keys(input).length===1)return null;
  if(event!=='none'&&(event!=='ferries'||source!=='tide'))
    throw new StudioError('The boats belong to the Tide Room. Choose that set or turn off the action.');
  const preset=practiceSets.get(source);
  if(typeof source!=='string'||(!preset&&!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(source))||
      Object.keys(selection).some(k=>!['control','left','right'].includes(k)))
    throw new StudioError('Select a saved location and three camera marks.');
  const {plan,revision}=preset?{plan:exportPlan(preset.create()),revision:null}:rooms.forCrew(p,source);
  const read=k=>markNumber(selection[k],plan.stops.length);
  const set={plan,control:read('control'),left:read('left'),right:read('right'),
    light:choice(light,{afternoon:1,sunset:1,blue:1,...(plan.daylight&&{measured:1})},'light'),coast:source==='tide'};
  if(event!=='none')set.event=event;
  if(preset&&source!=='tide')set.preset=source;
  checkRoute(set);
  return {source,revision,set};
}
