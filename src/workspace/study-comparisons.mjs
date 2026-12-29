import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {samePair} from './staff-store.mjs';
import {currentPicks} from './crew-desk.mjs';
import {studyFacts,casting} from './study-facts.mjs';
import {alternatives} from './study-options.mjs';
import {preciseJob} from './precise.mjs';

export const studyComparisonSchema=`
  CREATE TABLE IF NOT EXISTS study_comparison (
    crew TEXT PRIMARY KEY REFERENCES crew_call(id),
    source TEXT NOT NULL REFERENCES crew_workflow(id),
    editor TEXT NOT NULL CHECK(editor IN ('rules','exposure')),
    snapshot TEXT NOT NULL CHECK(json_valid(snapshot)), stamp TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS study_comparison_by_source ON study_comparison(source);
  PRAGMA user_version=224;
`;
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const fields=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).sort().join(' ')===keys;
function check(ok,message='Review both versions and the crew first.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function sign(p,source,editor,crew,snapshot){
  return fingerprint([p,source,editor,crew.id,crew.title,crew.brief,crew.options,crew.parts,crew.reviews,snapshot]);
}

// The only data delivered to crew assignments are the creator's question
// and the two approved lines. Project settings are an editor-only snapshot.
export function studyComparisons(db,write,{rules,exposure,staff,desk}){
  const one=db.prepare(`SELECT c.source,c.editor,c.snapshot,c.stamp FROM study_comparison c
    JOIN crew_workflow w ON w.id=c.source JOIN crew_call a ON a.id=c.crew
    WHERE c.crew=? AND w.project_id=? AND a.project_id=?`);
  const prior=db.prepare('SELECT id FROM crew_call WHERE project_id=? AND request=?');
  const recent=db.prepare(`SELECT c.crew,a.brief FROM study_comparison c JOIN crew_call a ON a.id=c.crew
    JOIN crew_workflow w ON w.id=c.source WHERE w.project_id=? AND a.project_id=? AND c.source=? AND c.editor=?
    ORDER BY c.rowid DESC LIMIT 5`);
  function lookup(p,source,editor){
    check(uuid(source)&&['rules','exposure'].includes(editor));
    return (editor==='rules'?rules:exposure).inspect(p,source);
  }
  function preview(p,source,editor,body){
    check(fields(body,'kind pair')&&body.kind==='study-preview');
    const {key}=lookup(p,source,editor);
    const {rows,title}=studyFacts(key,body.pair);
    return {rows,title,...casting(key)};
  }
  function save(p,source,editor,body){
    check(fields(body,'kind options pair people question request selected')&&body.kind==='study-crew'&&uuid(body.request));
    const {request,selected,people,question}=body;
    return inLineup(db,write,token=>{
      const {key}=lookup(p,source,editor);
      const {rows,pair,title}=studyFacts(key,body.pair);
      check(Array.isArray(selected)&&selected.length>0&&selected.length<=rows.length&&
        new Set(selected).size===selected.length&&selected.every(name=>rows.some(r=>r.name===name)));
      const options=alternatives(rows,selected);
      check(preciseJob(options)&&preciseJob(body.options)&&samePair(options,body.options),
        'The selected settings must match the two lines you reviewed.');
      const previous=prior.get(p,request);
      const id=staff.save(p,{kind:'staff',request,title,brief:question,people,reviews:[],options},token);
      const crew=staff.open(p,id);
      const snapshot={key,pair,selected};
      const stamp=sign(p,source,editor,crew,snapshot);
      if(previous){
        const old=one.get(id,p,p);
        check(old&&old.stamp===stamp&&old.source===source&&old.editor===editor&&old.snapshot===JSON.stringify(snapshot),
          'This receipt belongs to a different comparison. Check your saved crews.',409);
      }else db.prepare('INSERT INTO study_comparison VALUES (?,?,?,?,?)').run(id,source,editor,JSON.stringify(snapshot),stamp);
      return {request,id};
    });
  }
  function link(p,crew){
    const row=one.get(crew,p,p);
    if(row&&uuid(row.source))return {source:row.source,editor:row.editor,crew};
  }
  function open(p,source,editor,id,receipt=null){
    const {key}=lookup(p,source,editor);
    const crew=staff.open(p,id);
    const row=one.get(id,p,p);
    const missing='Open a saved comparison for this assignment.';
    check(row?.source===source&&row.editor===editor,missing,404);
    const saved=JSON.parse(row.snapshot);
    check(saved?.key===key&&Array.isArray(saved.selected)&&row.stamp===sign(p,source,editor,crew,saved),
      'The saved comparison has changed. Restore the original copy.',409);
    const {pair,rows,proof}=studyFacts(key,saved.pair);
    const options=alternatives(rows,saved.selected);
    check(samePair(options,crew.options),'Recheck the original options before using this comparison.',409);
    const view={id,pair,options,proof,brief:crew.brief};
    if(receipt!==null){
      check(typeof receipt==='string'&&/^[a-f0-9]{64}$/u.test(receipt));
      const match=currentPicks(desk.open(p,id)).find(answer=>answer.receipt===receipt);
      check(match&&['A','B'].includes(match.comparison.pick),
        'This recommendation is no longer current. Check the latest answer in Crew desk.',409);
      const part=field=>match.parts.find(p=>p.field===field);
      view.answer={pick:match.comparison.pick,role:match.role,author:part('pick').author,basis:part('basis').value,test:part('check').value};
    }
    return view;
  }
  return {preview,save,open,link,list:(p,source,editor)=>recent.all(p,p,source,editor)};
}
