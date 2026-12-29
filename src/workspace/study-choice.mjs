import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {studyFacts} from './study-facts.mjs';

export const studyChoiceSchema=`
  CREATE TABLE IF NOT EXISTS study_choice (
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),stamp TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=226;
`;

function check(ok,message='Check the selected version and the original answer.',status=400){
  if(!ok)throw new StudioError(message,status);
}

function anchor(value){
  check(value&&typeof value==='object'&&Object.keys(value).sort().join(' ')==='answer id kind side');
  const {kind,id,answer,side}=value;
  check(['proposal','pair'].includes(kind)&&['A','B'].includes(side)&&
    typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id)&&
    typeof answer==='string'&&/^[a-f0-9]{64}$/u.test(answer));
  return {kind,id,answer,side};
}

// A crew recommendation is a vote on the creator's versions. An editor
// suggestion is a proposed change. Do not credit the original or the other side.
function contributors(view,side){
  const authors=view.authors?.filter(person=>(person.side??'B')===side)
    ??(view.answer?.pick===side?[{role:view.answer.role,pick:view.answer.change}]:[]);
  return authors.map(({role,pick})=>({role,name:findSpecialist(role).name,...(pick&&{change:pick})}));
}

function offers(view,kind,answer){
  const result={};
  for(const side of ['A','B']){
    const people=contributors(view,side);
    if(!people.length)continue;
    const label=(kind==='pair'?'Recommended':'Proposed')+' by '+people.map(p=>p.name).join(', ');
    result[side]={label,ref:{kind,id:view.id,answer,side}};
  }
  return result;
}

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const stamp=(p,entry,settings,snapshot)=>fingerprint([p,entry.id,entry.parent,entry.plan,settings,snapshot]);
const changed='The saved choice has changed. Check the original version before continuing.';

export function studyChoices(db,{open,resolve,inspect}){
  const read=db.prepare('SELECT snapshot,stamp FROM study_choice WHERE workflow=?');
  const insert=db.prepare('INSERT INTO study_choice(workflow,snapshot,stamp) VALUES(?,?,?)');

  // Resolve the original answer inside the assignment write. Names, changes
  // and the other take never come from the browser. Keep no model prose.
  function keep(p,source,editor,settings,value,id){
    const ref=anchor(value);
    const view=resolve(p,source,editor,ref);
    const people=contributors(view,ref.side);
    check(people.length&&same(settings,view.pair[ref.side]),'The settings differ from that choice. Save independently or reopen it.',409);
    const snapshot={editor,ref,people,other:view.pair[ref.side==='B'?'A':'B']};
    const entry=open(p,id);
    check(entry.parent===source);
    insert.run(id,JSON.stringify(snapshot),stamp(p,entry,settings,snapshot));
  }

  function record(p,entry,settings){
    const row=read.get(entry.id);
    if(!row)return;
    const data=JSON.parse(row.snapshot);
    check(data&&stamp(p,entry,settings,data)===row.stamp,changed,409);
    return data;
  }

  function retry(p,entry,settings,value){
    const saved=record(p,entry,settings);
    check(same(saved?.ref,value===undefined?undefined:anchor(value)),
      'Open the saved assignment before changing its choice.',409);
  }

  // History may outlive a corrected reply. The archived pair can be viewed
  // again, but can never authorize another save on the specialist's behalf.
  function card(p,entry){
    if(entry.revised)return;
    const row=read.get(entry.id);
    if(!row)return;
    const editor=JSON.parse(row.snapshot)?.editor;
    check(['exposure','rules'].includes(editor),changed,409);
    const {saved}=inspect(p,entry.id,editor);
    const {ref,people}=record(p,entry,saved?.settings);
    return {editor,source:entry.parent,workflow:entry.id,kind:ref.kind,id:ref.id,side:ref.side,people};
  }

  function history(p,info,editor){
    const saved=record(p,open(p,info.id),info.saved?.settings);
    check(saved&&saved.editor===editor,'Open an assignment with a saved choice.',404);
    const {ref,people,other}=saved;
    const settings=info.saved.settings;
    const {pair,proof}=studyFacts(info.key,ref.side==='A'?{A:settings,B:other}:{A:other,B:settings});
    check(same(pair[ref.side],settings)&&same(pair[ref.side==='A'?'B':'A'],other),changed,409);
    return {pair,proof,history:{side:ref.side,people,kind:ref.kind}};
  }
  return {keep,retry,card,offers,history};
}
