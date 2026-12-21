import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { follow } from '../rooms/navigation.mjs';
import { area } from './retakes.mjs';

export const angleSchema=`
  CREATE TABLE IF NOT EXISTS layout_angle_check(
    source TEXT PRIMARY KEY REFERENCES place_layout(id),
    result TEXT NOT NULL CHECK(json_valid(result)),
    digest TEXT NOT NULL, created TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=149;
`;

const join=' FROM layout_angle_check c JOIN place_layout l ON l.id=c.source WHERE l.project_id=? AND c.source=?';
export const angleReference='SELECT l.revision AS version'+join;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const stale=()=>new StudioError('Check the saved layout and photo models again.',409);

function validate(data,layout){
  const {version,film,back,metric,counts}=data??{},n=follow(layout.plan).length;
  if(!layout.plan.anchor||!n||hash(layout.plan)!==layout.sha256||version!==1||typeof metric!=='boolean'||
    !Array.isArray(counts)||counts.length!==(layout.plan.anchor.pair?2:1)||
    counts.some(v=>!Number.isSafeInteger(v)||v<5||v>48)||counts.length===2&&!metric)throw stale();
  for(const pass of [film,back]){
    if(!Array.isArray(pass)||pass.length!==n||
        pass.some(grid=>typeof grid!=='string'||grid.length!==area||/[^012-]/u.test(grid)))throw stale();
  }
  return {version,metric,counts,film,back};
}

export function angleBook(db,write,rooms){
  function open(p,id,key){
    const row=db.prepare('SELECT c.*,l.space'+join).get(p,id);
    if(!row||key&&key!==row.space)throw new StudioError('Open a photo check in this project and layout.',404);
    const layout=rooms.latest(p,row.space,id),result=validate(JSON.parse(row.result),layout);
    if(row.digest!==hash([id,layout.sha256,result]))throw stale();
    return {layout,key:row.space,result};
  }
  function exists(p,id){
    return !!db.prepare(angleReference).get(p,id);
  }
  function keep(p,key,id,digest,data){
    return write(()=>{
      const layout=rooms.latest(p,key);
      if(layout?.id!==id||layout.sha256!==digest)throw stale();
      const result=validate(data,layout);
      if(!exists(p,id)){
        db.prepare('INSERT INTO layout_angle_check VALUES(?,?,?,?)')
          .run(id,JSON.stringify(result),hash([id,digest,result]),new Date().toISOString());
      }
      return open(p,id,key).result;
    });
  }
  return {open,exists,keep};
}
