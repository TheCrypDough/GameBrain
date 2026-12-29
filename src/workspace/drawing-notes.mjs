import {cameraContract} from '../multiplane/crew-roles.mjs';
import {proposals} from '../figure/proposals.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {sourceParts,sourceKey} from './handoff.mjs';

export const drawingNoteSchema=`
  CREATE TABLE IF NOT EXISTS drawing_note(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    cel TEXT REFERENCES cel_version(id), plane TEXT REFERENCES plane_take(id),
    workflow TEXT NOT NULL REFERENCES crew_workflow(id), ref TEXT NOT NULL,
    frame INTEGER NOT NULL CHECK(frame>=0),
    excerpt TEXT NOT NULL CHECK(json_valid(excerpt)), created_at TEXT NOT NULL,
    review INTEGER NOT NULL DEFAULT 0 CHECK(review>=0),
    CHECK((cel IS NOT NULL)+(plane IS NOT NULL)=1),
    UNIQUE(cel,workflow,frame,ref), UNIQUE(plane,workflow,frame,ref)
  ) STRICT;
  PRAGMA user_version=217;
`;

const valid=value=>typeof value==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(value);
function check(ok,message='Choose a saved frame and a crew note.',status=400){
  if(!ok)throw new StudioError(message,status);
}

// A note records the exact text offered to the creator. It never follows
// the newest take, a new response or a changed model. It is not an approval.
function cards(details){
  return sourceParts(details).map(part=>({
    ref:sourceKey(part),author:part.author,label:part.label,text:part.value,
    kind:part.sheet?(part.direction?'Creator direction':'Sheet reference'):part.fixed?'Creator wording':'Proposal'
  }));
}

export function projectDrawingNotes(db,write,workflows){
  function playable(p,type,id){
    check(valid(id));
    const table=type==='cel'?'cel_version':'plane_take';
    const row=db.prepare(`SELECT frames FROM ${table} WHERE project_id=? AND id=?`).get(p,id);
    check(row,'Open a saved drawing or shot in this project.',404);
    return row;
  }
  function saved(p,type,id){
    return db.prepare(`SELECT id,workflow,frame,excerpt,review FROM drawing_note
      WHERE project_id=? AND ${type}=? ORDER BY frame,rowid`).all(p,id).map(({excerpt,...row})=>({...row,...JSON.parse(excerpt)}));
  }
  function view(p,type,id,from=null){
    check(type==='plane'||type==='cel');
    if(id)playable(p,type,id);
    check(from===null||valid(from));
    const notes=id?saved(p,type,id):[];
    const info=from?workflows.details(p,from):null;
    const recent=workflows.history(p).items.map(({id,title,version})=>({id,title,version}));
    const plan=info?.entry.plan;
    const camera=type==='plane'&&plan?.key==='framecamera'?{
      take:plan.cameraTake??null,frame:plan.cameraFrame??null,layer:plan.cameraLayer??null,
      fixed:(plan.locks??[]).flatMap(({shape,key,value,label})=>{
        const option=cameraContract.setting(shape,key,value);
        return option?[{...option,label,text:value}]:[];
      }),
      runs:proposals(info.threads,cameraContract)
    }:null;
    return {type,notes,recent,...(camera&&{camera}),crew:info?{id:from,title:info.entry.plan.title,brief:info.entry.plan.brief,
      version:info.entry.version,choices:cards(info)}:null};
  }
  function change(p,body){
    check(body&&typeof body==='object'&&!Array.isArray(body));
    const {type,take,workflow,frame,ref,note,review}=body;
    check(type==='plane'||type==='cel');
    return write(()=>{
      const {frames}=playable(p,type,take);
      if(body.action==='pin'){
        check(Object.keys(body).length===6&&valid(workflow)&&Number.isSafeInteger(frame)&&frame>=0&&frame<frames&&typeof ref==='string'&&ref.length>0&&ref.length<=300);
        const prior=db.prepare(`SELECT id FROM drawing_note WHERE project_id=? AND ${type}=? AND workflow=? AND frame=? AND ref=?`)
          .get(p,take,workflow,frame,ref);
        if(!prior){
          const options=cards(workflows.details(p,workflow)).filter(row=>row.ref===ref);
          check(options.length===1,'The reply changed. Reopen the crew before pinning it.',409);
          const used=db.prepare(`SELECT COUNT(*) AS n FROM drawing_note WHERE project_id=? AND ${type}=?`).get(p,take).n;
          check(used<100,'This version has 100 notes. Save a new version to add more.',409);
          db.prepare(`INSERT INTO drawing_note(id,project_id,${type},workflow,frame,ref,excerpt,created_at)
            VALUES(?,?,?,?,?,?,?,?)`).run(randomUUID(),p,take,workflow,frame,ref,JSON.stringify(options[0]),new Date().toISOString());
        }
      }else{
        check(body.action==='toggle'&&Object.keys(body).length===5&&valid(note)&&Number.isSafeInteger(review)&&review>=0);
        const row=db.prepare(`SELECT review FROM drawing_note WHERE project_id=? AND ${type}=? AND id=?`).get(p,take,note);
        check(row,'Choose a note on this exact version.',404);
        check(row.review===review||row.review===review+1,'A newer review exists. Reopen this version.',409);
        if(row.review===review)db.prepare('UPDATE drawing_note SET review=review+1 WHERE id=?').run(note);
      }
      return {take,notes:saved(p,type,take)};
    });
  }
  return {view,change};
}
