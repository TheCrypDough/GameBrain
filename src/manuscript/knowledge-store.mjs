import {knowledgeLimit,expectations} from './knowledge.mjs';
import {StudioError} from '../studio-fields.mjs';
import {selectionReader} from './continuity.mjs';

export const knowledgeSchema=`
  CREATE TABLE IF NOT EXISTS outline_knowledge(
    outline TEXT PRIMARY KEY REFERENCES story_outline(id),
    items TEXT NOT NULL CHECK(json_valid(items) AND json_type(items)='array')
  ) STRICT;
  PRAGMA user_version=258;
`;
const uuid=text=>typeof text==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(text);
const check=(ok,why='Review the character, fact and beat choices in Who knows what?',code=400)=>{
  if(!ok)throw new StudioError(why,code);
};
const keys=['id','actor','fact','decision','character','audience','skip','cue','goal','source'];

function line(value,max,optional=false){
  check(typeof value==='string'&&value.isWellFormed()&&value.length<=max&&!/\p{Cc}/u.test(value)&&(optional||value.trim()));
  return value.trim();
}
export function checkKnowledge(items,beats){
  check(Array.isArray(items)&&items.length<=knowledgeLimit);
  const seen=new Set();
  const reveal=v=>['opening','hidden','unknown'].includes(v)||beats.has(v);
  return items.map(item=>{
    check(item&&Object.keys(item).length===keys.length&&keys.every(k=>Object.hasOwn(item,k)));
    const {id,actor,fact,decision,character,audience,skip,cue,goal,source}=item;
    check(uuid(id)&&!seen.has(id)&&(source===null||uuid(source)));
    seen.add(id);
    check(beats.has(decision)&&reveal(character)&&reveal(audience)&&(skip==='same'||reveal(skip)));
    check(typeof goal==='string'&&Object.hasOwn(expectations,goal));
    return {id,actor:line(actor,80),fact:line(fact,280),decision,character,audience,skip,
      cue:line(cue,160,true),goal,source};
  });
}

export function knowledgeStore(db){
  const read=db.prepare('SELECT items FROM outline_knowledge WHERE outline=?');
  const save=db.prepare('INSERT INTO outline_knowledge(outline,items) VALUES(?,?)');
  const references=selectionReader(db);
  const text=id=>read.get(id)?.items??'[]';
  function keep(p,id,medium,items,before){
    if(!items.length)return;
    const old=new Map(before?.knowledge?.map(row=>[row.id,row]));
    let active;
    for(const item of items){
      if(!item.source)continue;
      const prior=old.get(item.id);
      // Keep the historical citation visible on an inherited observation.
      // New connections must point at current guidance in this medium.
      if(prior?.source===item.source&&prior.fact===item.fact&&prior.actor===item.actor&&before.medium===medium)continue;
      active??=references(p).byPick;
      const ref=active.get(item.source);
      check(ref&&!ref.issue&&['all',medium].includes(ref.medium),
        'That continuity reference changed. Choose current guidance or remove the link.',409);
    }
    save.run(id,JSON.stringify(items));
  }
  return {keep,text};
}
