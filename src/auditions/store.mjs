import {StudioError,required} from '../studio-fields.mjs';
import {roles,starter,runChecks} from './rules.mjs';
import {cleanReading,contains} from './probe.mjs';

export const auditionSchema=`
  CREATE TABLE IF NOT EXISTS actor_pair (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    family TEXT NOT NULL, version INTEGER NOT NULL, parent TEXT REFERENCES actor_pair(id),
    settings TEXT NOT NULL CHECK(json_valid(settings)), actor_data TEXT NOT NULL CHECK(json_valid(actor_data)),
    created TEXT NOT NULL, UNIQUE(family,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pair_project ON actor_pair(project_id,created);
  CREATE TABLE IF NOT EXISTS actor_reading (
    id TEXT PRIMARY KEY, pair TEXT NOT NULL REFERENCES actor_pair(id),
    result TEXT NOT NULL CHECK(json_valid(result)), created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pair_readings ON actor_reading(pair,created);
  PRAGMA user_version=122;
`;
export const fields=['id','parent','title','radius','question','expected','first','second',
  'firstGreeting','firstFallback','secondGreeting','secondFallback'];
const conflict=()=>{throw new StudioError('Check the latest pair, character versions and pinned recordings.',409)};
const missing=()=>{throw new StudioError('Open a character audition in this project.',404)};
const id=value=>{
  if(typeof value!=='string'||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(value))
    throw new StudioError('Use a saved audition or reopen the form.');
  return value;
};
function line(raw,name,limit){
  const value=required(raw,name,limit);
  if(!value.isWellFormed()||/[\x00-\x1f\x7f]/u.test(value))throw new StudioError('Enter plain text for '+name+'.');
  return value;
}
const now=()=>new Date().toISOString();
const query='SELECT * FROM actor_pair WHERE project_id=? AND id=?';
const read=r=>({id:r.id,pairId:r.pair,created:r.created,...JSON.parse(r.result)});

export function auditions(db,write,project,cards,content){
  function choices(p){
    return {cards:cards.list(p),voices:content.filmScores(p).filter(v=>v.size>0&&v.size<=12*1024*1024)};
  }
  function compose(p,settings){
    const available=choices(p);
    const {title,radius,question,expected}=settings;
    if(!/^[1-8]$/u.test(radius))throw new StudioError('Choose a hearing radius of 1–8 metres.');
    const pair={title:line(title,'Title',82),radius:Number(radius),
      question:question?line(question,'Fact question',260):'',expected:expected?line(expected,'Expected words',60):''};
    const used=new Set();
    for(const who of roles){
      const ref=settings[who];
      const actor=ref==='sample'?starter[who]:available.cards.find(c=>c.id+'.'+c.version===ref);
      if(!actor)conflict();
      const part={...actor,recordings:{}};
      for(const key of ['greeting','fallback']){
        const selected=settings[who+(key==='greeting'?'Greeting':'Fallback')];
        if(!selected)continue;
        const audio=available.voices.find(v=>v.version_id===selected);
        if(!audio)conflict();
        if(used.has(selected))throw new StudioError('Give each recorded line its own take.');
        used.add(selected);
        const {version_id,asset_id,sha256,title,label}=audio;
        part.recordings[key]={version_id,asset_id,sha256,title,label};
      }
      pair[who]=part;
    }
    if(pair.first.id&&pair.first.id===pair.second.id)throw new StudioError('Choose two different characters.');
    if(pair.expected&&(!pair.question||!contains(pair.first.canon,pair.expected)))
      throw new StudioError('Choose expected words from the signal operator’s known facts and supply a question.');
    return pair;
  }
  function list(p){
    project(p);
    return db.prepare(`SELECT id,version,created,json_extract(actor_data,'$.title') AS title FROM actor_pair a
      WHERE project_id=? AND version=(SELECT max(version) FROM actor_pair WHERE family=a.family)
      ORDER BY created DESC,rowid DESC`).all(p);
  }
  function history(p,key){
    const family=db.prepare(query).get(p,id(key))?.family;
    if(!family)missing();
    return db.prepare('SELECT id,version,created FROM actor_pair WHERE project_id=? AND family=? ORDER BY version DESC').all(p,family);
  }
  function status(p,key){
    const row=db.prepare(query).get(p,id(key));
    if(!row)missing();
    const {version,parent,created}=row;
    const pair=JSON.parse(row.actor_data),settings=JSON.parse(row.settings);
    const latest=db.prepare('SELECT id FROM actor_pair WHERE family=? ORDER BY version DESC LIMIT 1').get(row.family).id;
    const options=choices(p);
    const current=latest===key&&roles.every(who=>{
      const actor=pair[who];
      return (!actor.id||options.cards.some(c=>c.id===actor.id&&c.version===actor.version))&&
        Object.values(actor.recordings).every(v=>options.voices.some(f=>f.version_id===v.version_id&&f.sha256===v.sha256));
    });
    return {id:key,version,parent,created,settings,pair,current,latest};
  }
  function open(p,key){
    const take=status(p,key);
    const readings=db.prepare('SELECT * FROM actor_reading WHERE pair=? ORDER BY rowid DESC').all(key).map(read);
    return {...take,readings,checks:runChecks(take.pair)};
  }
  function requireCurrent(p,key){
    const take=open(p,key);
    if(!take.current)conflict();
    return take;
  }
  function save(p,data){
    if(!data||Object.keys(data).length!==fields.length||fields.some(k=>typeof data[k]!=='string'))
      throw new StudioError('Check the audition fields.');
    const key=id(data.id),parent=data.parent?id(data.parent):null;
    const settings=JSON.stringify(Object.fromEntries(fields.filter(k=>k!=='id'&&k!=='parent').map(k=>[k,data[k]])));
    return write(()=>{
      project(p);
      const old=db.prepare('SELECT * FROM actor_pair WHERE id=?').get(key);
      if(old){
        if(old.project_id!==p||old.parent!==parent||old.settings!==settings)conflict();
        return open(p,key);
      }
      const previous=parent?db.prepare(query).get(p,parent):null;
      if(parent&&(!previous||history(p,parent)[0].id!==parent))conflict();
      const pair=compose(p,JSON.parse(settings));
      db.prepare('INSERT INTO actor_pair VALUES (?,?,?,?,?,?,?,?)').run(key,p,previous?.family||key,
        (previous?.version||0)+1,parent,settings,JSON.stringify(pair),now());
      return open(p,key);
    });
  }
  function reading(p,key){
    const row=db.prepare(`SELECT r.* FROM actor_reading r JOIN actor_pair a ON r.pair=a.id
      WHERE a.project_id=? AND r.id=?`).get(p,id(key));
    if(!row)missing();
    return read(row);
  }
  function record(p,key,token,result){
    return write(()=>{
      const take=requireCurrent(p,key);
      const body=JSON.stringify(cleanReading(take,result));
      const old=db.prepare('SELECT * FROM actor_reading WHERE id=?').get(id(token));
      if(old){
        if(old.pair!==key||body!==old.result)conflict();
      }else db.prepare('INSERT INTO actor_reading VALUES (?,?,?,?)').run(token,key,body,now());
      return reading(p,token);
    });
  }
  function hasReading(key,token){
    const prior=db.prepare('SELECT pair FROM actor_reading WHERE id=?').get(id(token));
    if(prior&&prior.pair!==key)conflict();
    return !!prior;
  }
  function clip(p,key,version){
    const {pair,current}=status(p,key);
    if(!current)conflict();
    const track=roles.flatMap(who=>Object.values(pair[who].recordings)).find(r=>r.version_id===version);
    if(!track)missing();
    return track;
  }
  return {list,open,save,choices,requireCurrent,record,reading,history,hasReading,status,clip};
}
