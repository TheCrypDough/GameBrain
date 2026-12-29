import {StudioError} from '../studio-fields.mjs';
import {techniques} from '../look/profiles.mjs';
import {subjects} from './subjects.mjs';

export const designSchema=`
  CREATE TABLE IF NOT EXISTS design_sheet(
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    number INTEGER NOT NULL, family TEXT NOT NULL,parent TEXT REFERENCES design_sheet(id),
    edition INTEGER NOT NULL,name TEXT NOT NULL,pictures TEXT NOT NULL REFERENCES library_version(id),
    layout TEXT NOT NULL CHECK(json_valid(layout)),settings TEXT NOT NULL CHECK(json_valid(settings)),
    look_id TEXT REFERENCES project_look(id),workflow TEXT REFERENCES crew_workflow(id),
    mission TEXT REFERENCES mission(id),created TEXT NOT NULL,
    UNIQUE(project_id,number),UNIQUE(family,edition)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS design_sources ON design_sheet(pictures);
  PRAGMA user_version=212;
`;

const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const optional=id=>id===null||uuid(id);
const whole=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const bool=b=>typeof b==='boolean';
const match=(v,names)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===names.length&&names.every(k=>Object.hasOwn(v,k));
const check=(ok,m='Check the drawing, its notes and the selected views.',status=400)=>{
  if(!ok)throw new StudioError(m,status);
};
const three=v=>Array.isArray(v)&&v.length===3;
const text=(v,max)=>typeof v==='string'&&v.length<=max&&v.isWellFormed()&&!/[\p{Cc}]/u.test(v.replaceAll('\n',''));
function choices(value){
  check(match(value,['id','parent','name','workflow','mission','look','study','mode','lines','views']));
  const {id,parent,name,workflow,mission,look,study,mode,lines,views}=value;
  check(uuid(id)&&optional(parent)&&optional(workflow)&&optional(mission)&&(!mission||workflow)&&optional(look));
  check(text(name,64)&&name.trim()&&!name.includes('\n'),'Give the sheet a name on one line, up to 64 characters.');
  check(typeof study==='string'&&Object.hasOwn(subjects,study)&&typeof mode==='string'&&
    (['original','values','silhouette','active'].includes(mode)||Object.hasOwn(techniques,mode))&&
    (mode==='active')===!!look);
  check(three(lines)&&lines.every(n=>whole(n,1,99))&&three(views));
  const layers=[];
  const ordered=views.map(v=>{
    check(match(v,['image','ink','note','x','y','zoom','flip']));
    const {image,ink,note,x,y,zoom,flip}=v;
    check(bool(image)&&bool(ink)&&bool(flip)&&text(note,180)&&whole(x,-100,100)&&whole(y,-100,100)&&whole(zoom,25,400));
    if(image)layers.push('image');
    if(ink)layers.push('ink');
    return {image,ink,x,y,zoom,flip,note};
  });
  check(layers.length,'Add a drawing or a picture before saving.');
  return {id,parent,name:name.trim(),workflow,mission,look,layers,settings:{study,mode,lines,views:ordered}};
}

const columns='id,number,family,parent,edition,name,created';

export function designSheets(db,write,project,library,looks,workflows){
  const sourceQuery=db.prepare(`SELECT v.id,v.sha256,v.size FROM library_version v
    JOIN design_sheet t ON t.pictures=v.id WHERE t.project_id=? AND v.sha256=? LIMIT 1`);
  const source=(p,hash)=>sourceQuery.get(p,hash)??null;
  const byID=db.prepare(`SELECT ${columns},pictures,layout,settings,look_id AS look,workflow,mission
    FROM design_sheet WHERE project_id=? AND id=?`);
  function open(p,id){
    check(uuid(id));
    const record=byID.get(p,id);
    check(record,'Open a design sheet in this project.',404);
    const {pictures,settings,layout,...meta}=record;
    const version=db.prepare('SELECT id,size,sha256 FROM library_version WHERE id=?').get(pictures);
    const plan=JSON.parse(layout),poses=plan.rows.length;
    return {...meta,settings:JSON.parse(settings),plan,version,poses,fps:24,frames:poses*2};
  }
  function page(p,before=null){
    project(p);check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT ${columns} FROM design_sheet
      WHERE project_id=? AND (? IS NULL OR number<?) ORDER BY number DESC LIMIT 24`).all(p,before,before);
    const last=rows.at(-1)?.number;
    return {rows,before:last>1?last:null};
  }
  function save(p,info,data,file){
    const {id,parent,workflow,mission,name,look,layers,settings}=choices(info);
    const {plan,sha256,bytes}=data;
    check(plan.fps===24&&plan.fit==='contain'&&plan.screen==='square'&&plan.rows.length===layers.length&&
      plan.rows.every(row=>row.hold===2&&row.x===0&&row.y===0&&row.zoom===100));
    const layout=JSON.stringify(plan),state=JSON.stringify(settings);
    return write(()=>{
      project(p);
      const seen=db.prepare('SELECT * FROM design_sheet WHERE id=?').get(id);
      const cached=source(p,sha256);
      if(seen){
        check(seen.project_id===p&&cached?.id===seen.pictures&&seen.layout===layout&&seen.settings===state&&
          seen.parent===parent&&seen.workflow===workflow&&seen.mission===mission&&seen.look_id===look&&seen.name===name,
          'This version already contains different work. Save a new version.',409);
        return {versionId:cached.id};
      }
      const previous=parent?open(p,parent):null;
      if(look)looks.open(p,look);
      if(workflow){
        const {entry,threads}=workflows.details(p,workflow,mission);
        check(entry.plan.key==='designsheet'&&(!mission||threads.some(t=>t.mission===mission)),
          'Choose an art team from this project.',409);
      }
      const family=previous?.family??id;
      const next=(key,v,col)=>1+db.prepare(`SELECT COALESCE(MAX(${col}),0) AS n FROM design_sheet WHERE ${key}=?`).get(v).n;
      const number=next('project_id',p,'number'),edition=next('family',family,'edition');
      check(cached||file?.sha256===sha256&&file.size===bytes.length,'Check the saved pictures.',409);
      const versionId=cached?.id??library.saveDesignPictures(name,file).versionId;
      db.prepare('INSERT INTO design_sheet VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        id,p,number,family,parent,edition,name,versionId,layout,state,look,workflow,mission,new Date().toISOString());
      return {versionId};
    });
  }
  return {open,page,save,source};
}

export function layerOrder(info){return choices(info).layers;}
