import {editCheck} from './edit-check.mjs';
import {editorReferences} from './editor-references.mjs';
import {StudioError} from '../studio-fields.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {editCode} from './precise.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {choices,combination} from './edit-combinations.mjs';
import {editMenu,trialFor,focusChoices} from './edit-menu.mjs';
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

export function studyEdits(db,write,{rules,exposure,open,details,lineups,insert,individualPlan,draft,clean,uuid}){
  const references=editorReferences(db,{open,details,lineups});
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
    check((exact(body,'kind settings')||exact(body,'kind mode settings')&&body.mode==='drawn')&&body.kind==='edit-preview');
    const {key,role}=lookup(p,source,editor);
    const {need,question,variants,original,actions}=editMenu(key,body.settings,body.mode==='drawn');
    const focus=list=>focusChoices(key,original,list).map(({id,label})=>({id,label}));
    const {team,roster}=casting(key);
    return {role,need,question,team,roster,briefLimit,focus:focus(actions),sources:references.list(p,source),
      variants:variants.map(({label,need,actions:list})=>({label,need,focus:focus(list)}))};
  }
  function fields(p,source,editor,body){
    check(exact(body,'from kind')&&body.kind==='edit-fields'&&uuid(body.from));
    lookup(p,source,editor);
    return references.preview(p,source,body.from);
  }
  function save(p,source,editor,body){
    const selected=body&&Object.hasOwn(body,'references');
    const drawn=body?.mode==='drawn';
    const linked=body&&Object.hasOwn(body,'shot');
    if(linked)check(editor==='exposure'&&drawn&&uuid(body.shot),'Choose a saved Motion shot.');
    const keys=(drawn?'kind mode need question ':'kind need question ')+(selected?'references ':'')+'request role settings'+(linked?' shot':'');
    check((exact(body,keys)||exact(body,'invite '+keys)||exact(body,'focus invite '+keys))&&
      body.kind==='edit-request'&&uuid(body.request));
    const {request,question,role}=body;
    return write(()=>{
      const {key}=lookup(p,source,editor);
      // Only the private editor snapshot carries this reference. It never enters the crew plan.
      if(linked)check(db.prepare('SELECT 1 FROM exposure_shot WHERE id=? AND project_id=? AND style=?')
        .get(body.shot,p,key),'Choose a saved shot from this project and Motion style.',404);
      const invite=Object.hasOwn(body,'invite')?body.invite:[];
      check(Array.isArray(invite)&&invite.length<=3,'Invite up to three other specialists.');
      const ids=[role,...invite],{roster}=casting(key);
      check(new Set(ids).size===ids.length&&ids.every(id=>typeof id==='string'&&
        roster.some(d=>d.people.some(m=>m.id===id))),'Choose different people from the Studio team.');
      const menu=editMenu(key,body.settings,drawn);
      const {original}=menu;
      const offer=[menu,...menu.variants].find(row=>equal(row.need,body.need));
      check(offer,'Starting settings changed. Review the new edits.',409);
      const {need,actions}=offer;
      const brief=clean(question,'Goal',briefLimit);
      const focus=Object.hasOwn(body,'focus')?body.focus:[];
      const available=focusChoices(key,original,actions);
      check(Array.isArray(focus)&&focus.length<=ids.length&&
        focus.every(item=>Array.isArray(item)&&item.length===2&&ids.includes(item[0])&&available.some(c=>c.id===item[1]))&&
        new Map(focus).size===focus.length&&(!focus.length||ids.length>1&&available.length>1),
        'Choose available controls for the invited people.');
      const chosen=new Map(focus.map(([id,field])=>[id,available.find(c=>c.id===field)]));
      const people=ids.map(id=>individualPlan(id,brief,false,chosen.has(id)?{...need,menu:chosen.get(id).menu}:need));
      const plan=people.length===1?people[0]:{...people[0],key:'edit-round',need,
        title:'Edit proposals · '+ids.length+' specialists',
        goal:'Consider the goal independently. Choose one available change or ask for input.',
        jobs:ids.map(id=>[id,chosen.has(id)?'Focus on '+chosen.get(id).label+'.':'Propose one edit from your specialty.']),
        ...(chosen.size&&{focus:ids.filter(id=>chosen.has(id)).map(id=>[id,chosen.get(id).label])}),
        locks:people.flatMap(person=>person.locks)};
      const old=previous.get(p,request);
      if(selected)plan.inputs=references.read(p,source,body.references,old&&open(p,old.id).plan);
      check(draft(plan).question.length<=specialistMessageLimit,selected?
        'Leave out a field or shorten the goal to fit this assignment.':'Shorten the goal to fit this assignment.');
      const snapshot=JSON.stringify({key,original,actions,...(drawn?{drawn:true}:{}),...(linked&&{shot:body.shot})});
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
  // Changing references or correcting an assignment keeps the exact controls.
  // Each new version gets its own replies.
  function inherit(p,entry){
    const {source,editor,snapshot,entry:parent}=read(p,entry.parent);
    check(equal(entry.plan.need,parent.plan.need));
    add.run(entry.id,source,editor,snapshot,signature(p,entry,source,editor,snapshot));
  }
  function replies(p,{entry,data}){
    const {plan}=entry;
    const work=entry.revised?null:details(p,entry.id);
    const threads=work?.threads.filter(row=>row.sameOptions)??[];
    return plan.jobs.map(([role])=>{
      const who={role,author:findSpecialist(role).name,focus:plan.focus?.find(([id])=>role===id)?.[1]};
      // A new assignment to one person cannot erase another person's
      // answer. A newer pending or failed task does hide that person's old one.
      const thread=threads.find(row=>row.tasks.some(t=>t.role===role));
      const task=thread?.tasks.find(t=>t.role===role);
      if(task?.state!=='completed'||task.contribution?.shape!=='editRequest')return who;
      const fields=task.contribution.fields;
      const menu=plan.locks.find(lock=>lock.role===role&&lock.key==='menu')?.value;
      if(fields.start!==plan.need.start||fields.menu!==menu||!editCode({start:plan.need.start,menu},fields.pick))return who;
      const code=editCode(plan.need,fields.pick);
      const stamp=draftStamp(task);
      const correction=questioned.get(p,entry.id,task.id,stamp);
      if(correction)return {...who,correction:correction.id};
      const action=data.actions.find(a=>a.code===code);
      if(!action||action.text!==fields.pick)return {...who,pick:fields.pick};
      const reply={basis:fields.basis,cost:fields.cost,test:fields.check};
      let measured;
      try{measured=editCheck(data,action.patch,reply);}
      catch{return {...who,pick:fields.pick,unavailable:true};}
      const reading={...measured,author:who.author,...(work.correctable?.space>0&&{ref:task.id+'.'+stamp})};
      return {...who,pick:action.text,patch:action.patch,...reply,reading,
        receipt:fingerprint([entry.id,thread.mission,role,task.id,stamp])};
    });
  }
  function summary(p,id){
    const binding=read(p,id);
    const {source,editor,entry,data}=binding;
    check(lookup(p,source,editor).key===data.key,'Open this proposal on its original assignment.',409);
    const results=replies(p,binding);
    const {need}=entry.plan;
    const card={source,editor,id,...(data.shot&&{privateShot:true}),menu:need.menu.split(' | '),start:need.start};
    const [{pick,receipt,correction,reading,unavailable}]=results;
    if(results.length===1)return {...card,pick,receipt,correction,reading,unavailable};
    const {pairs,together}=choices(data,need,results);
    return {...card,people:results.map(({author,focus,pick,receipt,correction,reading,unavailable})=>({author,focus,pick,receipt,correction,reading,unavailable})),
      pairs:pairs.map(({left,right,compare,mix,reason})=>({left:left[0].pick,right:right[0].pick,compare,mix,reason})),
      all:together?.receipt};
  }
  function restore(p,source,editor,id,receipt){
    const binding=read(p,id);
    const {entry,data}=binding;
    const {key}=lookup(p,source,editor);
    check(binding.source===source&&binding.editor===editor&&key===data.key,'Open this proposal on its original assignment.',404);
    let A;
    try{A=trialFor(key,data.original).settings;}
    catch{throw new StudioError('Check the original settings before continuing.',409);}
    const baseline={settings:A,id,name:entry.plan.title,...(data.drawn?{drawn:true}:{}),...(data.shot&&{shot:data.shot})};
    if(receipt===null)return {baseline};
    const results=replies(p,binding);
    const result=results.find(answer=>answer.receipt&&answer.receipt===receipt);
    if(!result&&results.length>1){
      const combo=combination(choices(data,entry.plan.need,results),receipt);
      if(combo){
        const {pair,proof}=studyFacts(key,{A:{...A,...combo.A},B:{...A,...combo.B}});
        const authors=combo.authors.map(({role,author,pick,basis,cost,test,side,reading})=>({role,author,pick,basis,cost,test,side,reading}));
        return {baseline,reopen:{id,pair,proof,brief:entry.plan.brief,proposal:entry.plan.need,kind:combo.kind,authors}};
      }
    }
    check(result,'This proposal is out of date. Review the latest answer.',409);
    const {pair,proof}=studyFacts(key,{A,B:{...A,...result.patch}});
    return {baseline,reopen:{id,pair,proof,brief:entry.plan.brief,proposal:entry.plan.need,
      answer:{pick:'B',role:result.role,author:result.author,change:result.pick,reading:result.reading,basis:result.basis,test:result.test,cost:result.cost}}};
  }
  return {inspect,fields,save,inherit,summary,restore,list:(p,source,editor)=>recent.all(source,editor,p)};
}
