import {StudioError} from '../studio-fields.mjs';
import {assemble,opportunities,partyTurn} from './party-rules.mjs';

export const partySchema=`
  CREATE TABLE IF NOT EXISTS quest_party(
    id TEXT PRIMARY KEY, level TEXT NOT NULL REFERENCES level_take(id), size INTEGER NOT NULL CHECK(size BETWEEN 2 AND 4),
    step INTEGER NOT NULL, state TEXT NOT NULL CHECK(json_valid(state)), updated TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS party_level ON quest_party(level);
  CREATE TABLE IF NOT EXISTS quest_party_action(
    room TEXT NOT NULL REFERENCES quest_party(id), step INTEGER NOT NULL, message TEXT NOT NULL,
    seat INTEGER NOT NULL, action TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY(room,step), UNIQUE(room,message)
  ) STRICT;
  PRAGMA user_version=199;
`;
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(s);
const now=()=>new Date().toISOString();
function requireThat(ok,message='Choose a party action.',code=400){
  if(!ok)throw new StudioError(message,code);
}

export function questParties(db,write,levels){
  function level(p,take){
    const saved=levels.open(p,take);
    requireThat(saved.genre==='quest','Open a saved RPG quest.',404);
    return saved;
  }
  function history(p,take,before){
    requireThat(before===undefined||Number.isSafeInteger(before)&&before>0);
    const saved=level(p,take);
    const rows=db.prepare(`SELECT id,step,size,rowid AS seq,updated FROM quest_party
      WHERE level=? AND rowid<? ORDER BY rowid DESC LIMIT 13`).all(take,before??Number.MAX_SAFE_INTEGER);
    return {saved,rows:rows.slice(0,12),before:rows.length>12?rows[11].seq:null};
  }
  function open(p,id){
    requireThat(uuid(id));
    const room=db.prepare(`SELECT r.* FROM quest_party r JOIN level_take l ON l.id=r.level
      WHERE l.project_id=? AND r.id=?`).get(p,id);
    requireThat(room,'Choose a party in this project.',404);
    const saved=level(p,room.level);
    const feed=db.prepare(`SELECT step,seat,label FROM quest_party_action
      WHERE room=? ORDER BY step DESC LIMIT 8`).all(id);
    return {id,saved,step:room.step,group:JSON.parse(room.state),feed};
  }
  function create(p,take,id,size){
    requireThat(uuid(id)&&[2,3,4].includes(size),'Choose two, three or four seats.');
    return write(()=>{
      level(p,take);
      db.prepare(`INSERT INTO quest_party VALUES (?,?,?,0,?,?) ON CONFLICT(id) DO NOTHING`)
        .run(id,take,size,JSON.stringify(assemble(size)),now());
      const existing=db.prepare('SELECT level,size FROM quest_party WHERE id=?').get(id);
      requireThat(existing.level===take&&existing.size===size,'This request belongs to another party.',409);
      return open(p,id);
    });
  }
  function act(p,id,{seat,action,expect,message}){
    requireThat(uuid(message)&&Number.isSafeInteger(expect)&&expect>=0&&typeof action==='string');
    return write(()=>{
      const {saved:{data},step,group}=open(p,id);
      requireThat(Number.isInteger(seat)&&seat>=0&&seat<group.heroes.length);
      const receipt=db.prepare('SELECT step,seat,action FROM quest_party_action WHERE room=? AND message=?').get(id,message);
      if(receipt){
        requireThat(receipt.step===expect+1&&receipt.seat===seat&&receipt.action===action,'That request was already used.',409);
        return open(p,id);
      }
      requireThat(step===expect,'The party moved. Review the new position and choose again.',409);
      requireThat(step<4096,'This rehearsal reached 4,096 moves. Start a new party.',409);
      const choice=opportunities(data,group,seat).find(a=>a.key===action&&!a.blocked);
      requireThat(choice,'This move is unavailable. Check your location and supplies.',409);
      const after=partyTurn(data,group,seat,action);
      const label=action.startsWith('go')?'Travel to '+choice.label:choice.label;
      db.prepare('INSERT INTO quest_party_action VALUES(?,?,?,?,?,?)').run(id,step+1,message,seat,action,label);
      db.prepare('UPDATE quest_party SET step=?,state=?,updated=? WHERE id=?')
        .run(step+1,JSON.stringify(after),now(),id);
      return open(p,id);
    });
  }
  return {create,history,open,act};
}
