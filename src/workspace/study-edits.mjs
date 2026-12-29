import {StudioError} from '../studio-fields.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {editCode} from './precise.mjs';
import {editMenu,trialFor} from './edit-menu.mjs';
import {casting,studyFacts} from './study-facts.mjs';
import {briefLimit} from './suggest.mjs';
import {draftStamp} from './critique-store.mjs';

export const studyEditSchema=`
  CREATE TABLE IF NOT EXISTS study_edit (
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),
    source TEXT NOT NULL REFERENCES crew_workflow(id),
    editor TEXT NOT NULL CHECK(editor IN ('rules','exposure')),
    snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),stamp TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS study_edit_by_source ON study_edit(source);
  PRAGMA user_version=225;
`;

function check(ok,message='Check the starting point and available edits.',status=400){
  if(!ok)throw new StudioError(message,status);
}

const exact=(body,keys)=>body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).sort().join(' ')===keys;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function signature(p,entry,source,editor,snapshot){
  return fingerprint([p,entry.id,entry.parent,entry.plan,source,editor,snapshot]);
}

export function studyEdits(db,write,{rules,exposure,open,details,insert,individualPlan,draft,clean,uuid}){
  const previous=db.prepare('SELECT id FROM crew_workflow WHERE project_id=? AND request=?');
  const one=db.prepare(`SELECT e.* FROM study_edit e JOIN crew_workflow a ON a.id=e.workflow
    JOIN crew_workflow w ON w.id=e.source WHERE a.project_id=? AND w.project_id=? AND e.workflow=?`);
  const add=db.prepare('INSERT INTO study_edit VALUES (?,?,?,?,?)');
  const recent=db.prepare(`SELECT e.workflow,w.version,json_extract(w.definition,'$.title') AS title
    FROM study_edit e JOIN crew_workflow w ON w.id=e.workflow
    WHERE e.source=? AND e.editor=? AND w.project_id=? ORDER BY w.version DESC LIMIT 5`);
  const questioned=db.prepare(`SELECT id FROM crew_workflow WHERE project_id=? AND parent=?
    AND json_extract(definition,'$.correction.task')=? AND json_extract(definition,'$.correction.stamp')=?
    ORDER BY version DESC LIMIT 1`);

  function lookup(p,source,editor){
    check(['rules','exposure'].includes(editor)&&uuid(source));
    return (editor==='rules'?rules:exposure).inspect(p,source);
  }
  function inspect(p,source,editor,body){
    check(exact(body,'kind settings')&&body.kind==='edit-preview');
    const {key,role}=lookup(p,source,editor);
    const {need,question,variants}=editMenu(key,body.settings);
    const {team,roster}=casting(key);
    return {role,need,question,team,roster,briefLimit,variants:variants.map(({label,need})=>({label,need}))};
  }
  function save(p,source,editor,body){
    check(exact(body,'kind need question request role settings')&&body.kind==='edit-request'&&uuid(body.request));
    const {request,question,role}=body;
    return write(()=>{
      const {key}=lookup(p,source,editor);
      check(typeof role==='string'&&casting(key).roster.some(d=>d.people.some(m=>m.id===role)),'Choose a specialist.');
      const menu=editMenu(key,body.settings);
      const {original}=menu;
      const offer=[menu,...menu.variants].find(row=>equal(row.need,body.need));
      check(offer,'Starting settings changed. Review the new edits.',409);
      const {need,actions}=offer;
      const plan=individualPlan(role,clean(question,'Goal',briefLimit),false,need);
      check(draft(plan).question.length<=specialistMessageLimit,'Shorten the goal to fit this assignment.');
      const snapshot=JSON.stringify({key,original,actions});
      const old=previous.get(p,request);
      if(old){
        const row=one.get(p,p,old.id),entry=open(p,old.id);
        check(entry.parent===source&&equal(entry.plan,plan)&&row?.editor===editor&&row.source===source&&
          row.snapshot===snapshot&&row.stamp===signature(p,entry,source,editor,snapshot),
          'That request is already saved with different settings.',409);
        return {request,id:old.id};
      }
      const entry=insert(p,request,source,plan);
      add.run(entry.id,source,editor,snapshot,signature(p,entry,source,editor,snapshot));
      return {request,id:entry.id};
    });
  }
  function read(p,id){
    const entry=open(p,id),row=one.get(p,p,id);
    check(row&&entry.plan.need?.type==='edit','Choose a proposal from this project.',404);
    const {source,editor,snapshot,stamp}=row;
    check(stamp===signature(p,entry,source,editor,snapshot),'The saved proposal changed. Restore the original.',409);
    return {entry,source,editor,snapshot,data:JSON.parse(snapshot)};
  }
  // A correction never mutates the previous question or reuses its reply.
  function inherit(p,entry){
    const {source,editor,snapshot,entry:parent}=read(p,entry.parent);
    check(equal(entry.plan.need,parent.plan.need));
    add.run(entry.id,source,editor,snapshot,signature(p,entry,source,editor,snapshot));
  }
  function answer(p,{entry,data}){
    if(entry.revised)return;
    const {plan}=entry,role=plan.jobs[0][0];
    const thread=details(p,entry.id).threads.find(row=>row.sameOptions);
    const task=thread?.tasks.find(t=>t.role===role);
    if(task?.state!=='completed'||task.contribution?.shape!=='editRequest')return;
    const fields=task.contribution.fields;
    if(fields.start!==plan.need.start||fields.menu!==plan.need.menu)return;
    const code=editCode(plan.need,fields.pick);
    const stamp=draftStamp(task);
    const correction=questioned.get(p,entry.id,task.id,stamp);
    if(correction)return {correction:correction.id};
    const action=data.actions.find(a=>a.code===code);
    if(!action||action.text!==fields.pick)return {pick:fields.pick};
    return {pick:action.text,patch:action.patch,basis:fields.basis,cost:fields.cost,test:fields.check,
      receipt:fingerprint([entry.id,thread.mission,role,task.id,stamp])};
  }
  function summary(p,id){
    const binding=read(p,id);
    const {source,editor,entry}=binding;
    check(lookup(p,source,editor).key===binding.data.key,'Open this proposal on its original assignment.',409);
    const result=answer(p,binding);
    return {source,editor,id,menu:entry.plan.need.menu.split(' | '),start:entry.plan.need.start,
      ...(result&&{pick:result.pick,receipt:result.receipt,correction:result.correction})};
  }
  function restore(p,source,editor,id,receipt){
    const binding=read(p,id);
    const {entry,data}=binding;
    const {key}=lookup(p,source,editor);
    check(binding.source===source&&binding.editor===editor&&key===data.key,'Open this proposal on its original assignment.',404);
    let A;
    try{A=trialFor(key,data.original).settings;}
    catch{throw new StudioError('Check the original settings before continuing.',409);}
    const baseline={settings:A,id,name:entry.plan.title};
    if(receipt===null)return {baseline};
    const result=answer(p,binding);
    check(typeof receipt==='string'&&result?.receipt===receipt,'This proposal is out of date. Review the latest answer.',409);
    const {pair,proof}=studyFacts(key,{A,B:{...A,...result.patch}});
    return {baseline,reopen:{id,pair,proof,brief:entry.plan.brief,proposal:entry.plan.need,
      answer:{pick:'B',author:entry.plan.title,change:result.pick,basis:result.basis,test:result.test,cost:result.cost}}};
  }
  return {inspect,save,inherit,summary,restore,list:(p,source,editor)=>recent.all(source,editor,p)};
}
