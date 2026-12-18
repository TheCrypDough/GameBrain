import { createHash } from 'node:crypto';
import { compareFact } from './story-carry.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

// A change selects an accepted decision, never a copy of an agent reply.
// Revisions and removals append to the same private project history.
export const storyBibleSchema = `
  CREATE TABLE IF NOT EXISTS story_bible_change (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL CHECK(version>0),
    entry_id TEXT NOT NULL,
    decision_id TEXT NOT NULL REFERENCES project_decision(id),
    action TEXT NOT NULL CHECK(action IN ('keep','retire')),
    topic TEXT NOT NULL,
    medium TEXT NOT NULL CHECK(medium IN ('film','play','both')),
    place TEXT NOT NULL CHECK(json_valid(place)),
    source_hash TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS story_bible_entries ON story_bible_change(project_id,entry_id,version);
  PRAGMA user_version = 111;
`;

export const factTopics = {
  world:'World rules', timeline:'Timeline', character:'Character', speech:'Dialogue and voice',
  appearance:'Costume and makeup', makeup:'Hair and makeup', action:'Player choices', picture:'Art and camera', sound:'Music and sound'
};
export const factMedia = {both:'Film and play', film:'Film only', play:'Play only'};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed = () => new StudioError('The story bible or a source decision changed. Check the current version.',409);
const missing = () => new StudioError('Choose a saved story bible entry from this project.',404);
const badPlace = () => new StudioError('Choose a scene, branch, shot or revision in this project.');
const sourceHash = record => hash([record.decision_id,record.title,record.direction,record.outcome,record.rationale]);

export function createStoryBible(db,write,project) {
  const head = id => db.prepare('SELECT coalesce(max(version),0) AS v FROM story_bible_change WHERE project_id=?').get(id).v;
  const recent = `SELECT d.id AS decision_id,d.title,d.direction,d.outcome,d.rationale
    FROM project_decision d WHERE d.project_id=? AND d.outcome='accepted'
    AND NOT EXISTS (SELECT 1 FROM project_decision n WHERE n.supersedes=d.id)`;
  function decision(id,decisionId) {
    if (!uuid.test(decisionId)) throw missing();
    const source=db.prepare(recent+' AND d.id=?').get(id,decisionId);
    if (!source) throw new StudioError('Choose a current, accepted project decision.',409);
    return source;
  }

  // A shot's ID is tied to its storyboard version. Two placements of
  // the same media have different IDs even when their titles match.
  function place(id,key,rawName) {
    const name=rawName.trim();
    if (key==='scene' || key==='branch') {
      const label=required(name,'Scene or branch name',80);
      return {key, label, kind:key};
    }
    if (name) throw new StudioError('Only a named scene or branch needs a name.');
    if (key==='project') return {key,label:'Whole project',kind:'project'};
    const [type,ref,version,shotId]=key.split('/');
    if (!uuid.test(ref)) throw badPlace();
    if (type==='revision' && key==='revision/'+ref) {
      const item=db.prepare('SELECT label FROM revision WHERE project_id=? AND id=?').get(id,ref);
      if (!item) throw badPlace();
      return {key,label:'Revision · '+item.label,kind:'revision'};
    }
    if (type!=='board' || !uuid.test(shotId) || !/^[1-9]\d{0,8}$/u.test(version) ||
        key!==['board',ref,version,shotId].join('/')) throw badPlace();
    const board=db.prepare(`SELECT v.content FROM storyboard_version v JOIN storyboard b ON b.id=v.storyboard_id
      WHERE b.project_id=? AND b.id=? AND v.version=?`).get(id,ref,Number(version));
    if (!board) throw badPlace();
    const {title,shots}=JSON.parse(board.content);
    const position=shots.findIndex(shot=>shot.id===shotId);
    if (position<0) throw badPlace();
    return {key,kind:'board',label:shotLabel(title,version,shots[position],position), stamp:hash(board.content)};
  }
  const shotLabel = (title,version,shot,index) => title+' · v'+version+' · Shot '+(index+1)+' · '+shot.title;

  function entries(id,version) {
    const rows=db.prepare(`SELECT c.*,d.title,d.direction,d.rationale,d.outcome,n.id AS replaced_by
      FROM story_bible_change c JOIN project_decision d ON d.id=c.decision_id AND c.project_id=d.project_id
      LEFT JOIN project_decision n ON n.supersedes=d.id
      WHERE c.project_id=? AND c.version<=? AND c.action='keep'
      AND NOT EXISTS (SELECT 1 FROM story_bible_change t WHERE t.project_id=c.project_id AND t.entry_id=c.entry_id
        AND t.version>c.version AND t.version<=?) ORDER BY c.version DESC`).all(id,version,version);
    return rows.map(row=>{
      if (sourceHash(row)!==row.source_hash) throw changed();
      const { carriedFrom, ...saved }=JSON.parse(row.place);
      return {id:row.entry_id, decision:row.decision_id, version:row.version,
        title:row.title, direction:row.direction, topic:row.topic, medium:row.medium,
        place:saved, replacedBy:row.replaced_by};
    });
  }

  function destinations(id,focus) {
    const items=new Map([['project','Whole project'],['scene','Named scene'],['branch','Named branch']]);
    const boards=db.prepare(`SELECT b.id,v.content,v.version FROM storyboard b
      JOIN storyboard_version v ON b.id=v.storyboard_id WHERE b.project_id=? AND
      v.version=(SELECT max(version) FROM storyboard_version WHERE storyboard_id=b.id)
      ORDER BY v.saved_at DESC,b.rowid DESC LIMIT 12`).all(id);
    for (const board of boards) {
      const {title,shots}=JSON.parse(board.content);
      shots.forEach((shot,i)=>items.set(['board',board.id,board.version,shot.id].join('/'),shotLabel(title,board.version,shot,i)));
    }
    for (const row of db.prepare('SELECT id,label FROM revision WHERE project_id=? ORDER BY rowid DESC LIMIT 24').all(id)) {
      items.set('revision/'+row.id,'Revision · '+row.label);
    }
    if (focus && !items.has(focus)) items.set(focus,place(id,focus,'').label);
    return [...items];
  }
  function read(id,version=head(id)) {
    const owner=project(id),latest=head(id);
    if (!Number.isSafeInteger(version) || version<0 || version>latest || latest && !version) throw missing();
    const changes=db.prepare(`SELECT c.action,c.version,c.created_at,d.title FROM story_bible_change c
      JOIN project_decision d ON d.id=c.decision_id AND d.project_id=c.project_id
      WHERE c.project_id=? AND c.version=?`).get(id,version);
    return { project:owner,version,latest,change:changes,facts:entries(id,version) };
  }

  const placement = (id,key)=>place(id,key,'');
  const compare = (id,entry)=>compareFact(db,read(id),entry,placement);

  function carry(id,entry,{requestId,token,confirm}) {
    project(id);
    if (!uuid.test(entry) || !uuid.test(requestId) || !/^[0-9a-f]{64}$/u.test(token) || confirm!=='yes') throw changed();
    const digest=hash(['carry',id,entry,requestId,token]);
    return write(()=>{
      const prior=db.prepare('SELECT request_hash,version FROM story_bible_change WHERE id=?').get(requestId);
      if (prior) {
        if (prior.request_hash!==digest) throw changed();
        return prior.version;
      }
      const offer=compare(id,entry);
      if (!offer.target || offer.token!==token) throw changed();
      const {fact,target,version}=offer;
      const record=decision(id,fact.decision);
      // The original entry and all of its reviews stay on that version.
      // Keep the origin on the new entry for history, outside the scope
      // sent to a specialist or included in the next continuity packet.
      const location={...target, carriedFrom:{id:fact.id,version:fact.version}};
      db.prepare(`INSERT INTO story_bible_change
        (id,project_id,version,entry_id,decision_id,action,topic,medium,place,source_hash,request_hash,created_at)
        VALUES(?,?,?,?,?,'keep',?,?,?,?,?,?)`).run(requestId,id,version+1,requestId,fact.decision,
          fact.topic,fact.medium,JSON.stringify(location),sourceHash(record),digest,new Date().toISOString());
      return version+1;
    });
  }

  return {
    read, placement, compare, carry,
    page(id,{v,decision:pick,focus,edit}={}) {
      if (v!==undefined && !/^[1-9]\d{0,9}$/u.test(v)) throw missing();
      const current=read(id,v===undefined?head(id):Number(v));
      const origins=new Map(db.prepare(`SELECT entry_id,place FROM story_bible_change
        WHERE project_id=? AND version<=? AND entry_id=id AND json_type(place,'$.carriedFrom')='object'`)
        .all(id,current.version).map(row=>[row.entry_id,JSON.parse(row.place).carriedFrom]));
      current.origins=origins;
      if (current.version!==current.latest) return current;
      current.latestBoard=new Map(db.prepare(`SELECT b.id,max(v.version) AS latest FROM storyboard b
        JOIN storyboard_version v ON v.storyboard_id=b.id WHERE b.project_id=? GROUP BY b.id`)
        .all(id).map(row=>[row.id,row.latest]));
      const selected=edit && current.facts.find(item=>item.id===edit && !item.replacedBy);
      if (edit && !selected) throw missing();
      const decisions=db.prepare(recent+' ORDER BY d.rowid DESC LIMIT 24').all(id);
      const target=selected?.decision ?? pick;
      if (target && !decisions.some(item=>item.decision_id===target)) decisions.unshift(decision(id,target));
      const chosen=selected?.place.key ?? focus;
      if (chosen && !['project','scene','branch'].includes(chosen)) place(id,chosen,'');
      return {...current,decisions,selected,pick:target,focus:chosen,destinations:destinations(id,chosen)};
    },
    save(id,fields) {
      project(id);
      const {requestId,version,entry='',decision:decisionId='',action,topic='',medium='',where='',name=''}=fields;
      if (!uuid.test(requestId) || !/^(0|[1-9]\d{0,9})$/u.test(version) ||
          entry && !uuid.test(entry) || !['keep','retire'].includes(action)) throw changed();
      const digest=hash([id,version,entry,decisionId,action,topic,medium,where,name]);
      return write(()=>{
        const existing=db.prepare('SELECT request_hash,version FROM story_bible_change WHERE id=?').get(requestId);
        if (existing) {
          if (existing.request_hash!==digest) throw changed();
          return existing.version;
        }
        const current=head(id);
        if (current!==Number(version)) throw changed();
        const active=entries(id,current);
        const prior=entry && active.find(item=>item.id===entry);
        if (entry && !prior) throw changed();
        let fact,source;
        if (action==='retire') {
          if (!prior || decisionId || topic || medium || where || name) throw changed();
          fact=prior;
          source=db.prepare('SELECT source_hash FROM story_bible_change WHERE project_id=? AND version=?').get(id,prior.version).source_hash;
        } else {
          const record=decision(id,decisionId);
          if (prior && prior.decision!==record.decision_id) throw changed();
          source=sourceHash(record);
          fact={decision:decisionId,topic:choice(topic,factTopics,'department'),medium:choice(medium,factMedia,'format'),
            place:place(id,where,name)};
          if (active.some(item=>item.decision===decisionId && item.medium===medium &&
              item.place.key===fact.place.key && item.place.label===fact.place.label &&
              (item.id!==entry || item.topic===topic))) throw new StudioError('That fact already has this scope.',409);
        }
        db.prepare(`INSERT INTO story_bible_change
          (id,project_id,version,entry_id,decision_id,action,topic,medium,place,source_hash,request_hash,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(requestId,id,current+1,entry||requestId,fact.decision,
            action,fact.topic,fact.medium,JSON.stringify(fact.place),source,digest,new Date().toISOString());
        return current+1;
      });
    }
  };
}
