import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { checkSettings,checkReport,frameCapture,totalLimit } from './coverage.mjs';
import { presets } from './worker.mjs';

export const reconstructionSchema=`
  CREATE TABLE IF NOT EXISTS place_reconstruction(
    capture TEXT PRIMARY KEY REFERENCES library_version(id),
    place TEXT NOT NULL REFERENCES studio_place(id),
    parent TEXT REFERENCES place_reconstruction(capture),
    fingerprint TEXT NOT NULL, receipt TEXT NOT NULL CHECK(json_valid(receipt)),
    digest TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(place,fingerprint)
  ) STRICT;
  PRAGMA user_version=143;
`;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('These photos or their captions changed. Reopen the set before continuing.',409);
const unpinned=()=>new StudioError('Pin the saved photos and camera check in this project before training.',409);
const pinAgain=()=>new StudioError('This result already exists. Pin it again in the project Library.',409);
const angle=value=>value===''?null:typeof value==='string'&&/^(?:\d+\.?\d*|\.\d+)$/u.test(value)?Number(value):NaN;
export function reconstructionBook(db,write,open,pictures,saveVersion,pinVersion){
  const query=`SELECT r.*,s.project_id,v.sha256,v.size,v.asset_id,v.filename,
    EXISTS(SELECT 1 FROM project_library_version x WHERE x.project_id=s.project_id AND x.version_id=r.capture) AS pinned
    FROM place_reconstruction r JOIN studio_place s ON s.id=r.place JOIN library_version v ON v.id=r.capture WHERE s.project_id=?`;
  function read(row){
    const {capture,place,parent,fingerprint,receipt,digest,created,asset_id,sha256,size,filename,pinned}=row;
    if(hash([place,capture,sha256,parent,fingerprint,receipt])!==digest)throw changed();
    return {capture,place,parent,digest,created,pinned:!!pinned,
      pin:{id:capture,sha256,size,filename,asset_id},...JSON.parse(receipt)};
  }
  function find(p,capture){
    const row=db.prepare(query+' AND r.capture=?').get(p,capture);
    return row?read(row):null;
  }
  function get(p,place,capture){
    const record=find(p,capture);
    if(!record||record.place!==place)throw new StudioError('Choose a reconstruction from this place.',404);
    return record;
  }
  function list(p,place){
    open(p,place);
    return db.prepare(query+' AND r.place=? ORDER BY r.rowid DESC LIMIT 80').all(p,place).map(row=>{
      const {capture,parent,created,kind,pinned,options,report,view}=read(row);
      return {capture,parent,created,kind,pinned,total:options.count,matched:report.poses.length,count:view.count};
    });
  }
  function inputs(p,place,fields){
    const site=open(p,place);
    if(fields.cleared!=='yes')throw new StudioError('Check permission for reconstruction and training on the Studio host.');
    const {kind}=fields;
    const images=new Map(pictures(p,place).map(v=>[v.version,v]));
    let options,sources,parent=null,origin;
    if(kind==='coverage'){
      let refs;
      try{refs=JSON.parse(fields.order);}catch{throw changed();}
      if(!Array.isArray(refs))throw changed();
      try{options=checkSettings({count:refs.length,fov:angle(fields.fov),baseline:angle(fields.baseline)});}
      catch(e){throw new StudioError(e.message);}
      sources=refs.map(item=>{
        const photo=images.get(item?.version);
        if(!photo?.pinned||photo.revision!==item.revision||photo.role==='plan')throw changed();
        const {version,revision,sha256,title,credit,rights,source,role,note,size}=photo;
        return {version,revision,sha256,title,credit,rights,source,role,note,size};
      });
      if(new Set(sources.map(s=>s.sha256)).size!==sources.length)
        throw new StudioError('Two photos contain identical bytes. Choose one copy of each view.');
      if(sources.reduce((sum,v)=>sum+v.size,0)>totalLimit)throw new StudioError('Keep the set to 320 MiB or less.');
    }else{
      if(!Object.hasOwn(presets,kind))throw new StudioError('Choose a draft or fine detail pass.');
      origin=get(p,place,fields.parent);
      if(origin.kind!=='coverage'||fields.digest!==origin.digest)throw changed();
      if(!origin.pinned)throw unpinned();
      parent=origin.capture;
      ({options,sources}=origin);
    }
    const pins=sources.map(({version,sha256})=>{
      const image=images.get(version);
      if(!image?.pinned||image.sha256!==sha256)throw unpinned();
      return {...image,id:version};
    });
    const fingerprint=hash([1,p,place,kind,parent,options,sources,origin?.digest]);
    const prior=db.prepare(query+' AND r.place=? AND r.fingerprint=?').get(p,place,fingerprint);
    if(prior&&!prior.pinned)throw pinAgain();
    return {kind,site,parent,options,sources,pins,origin,fingerprint,prior:prior?read(prior):null};
  }
  function result(request,{report,ply}){
    const {kind,origin,options,sources}=request;
    let view;
    try{
      report=checkReport(report,options);
      if(origin&&JSON.stringify(report)!==JSON.stringify(origin.report))throw changed();
      view=frameCapture(ply,report,kind);
    }catch{throw new StudioError('The output does not match a valid camera check. Try a closer set of views.');}
    const training=kind==='coverage'?null:{brush:'0.3.0',...presets[kind]};
    return {receipt:JSON.stringify({format:1,pycolmap:'4.2.1',kind,options,sources,report,view,training}),
      sha256:createHash('sha256').update(ply).digest('hex')};
  }
  function keep(p,place,fields,expected,output,file){
    return write(()=>{
      const fresh=inputs(p,place,fields);
      const {fingerprint,prior,sources,site,kind,parent}=fresh;
      if(fingerprint!==expected||file.sha256!==output.sha256||file.kind!=='model'||file.filename!=='reconstruction.ply')throw changed();
      if(prior)return [{assetId:prior.pin.asset_id,versionId:prior.capture}];
      const label=kind==='coverage'?'Camera check':presets[kind].title+' splat';
      const authors=[...new Set(sources.map(v=>v.credit).filter(Boolean))].join(', ');
      const saved=saveVersion(null,{title:site.name+' · '+label,label,tool:kind==='coverage'?'PyCOLMAP 4.2.1':'Brush 0.3.0',
        credit:authors&&authors.length<=200?authors:'See the private reconstruction for credits.',
        rights:'Private reconstruction. Each photo has its own terms. Check the source list and permissions before sharing.'},file);
      pinVersion(p,saved.versionId);
      const receipt=output.receipt;
      const digest=hash([place,file.id,file.sha256,parent,fingerprint,receipt]);
      db.prepare('INSERT INTO place_reconstruction VALUES(?,?,?,?,?,?,?)').run(file.id,place,parent,fingerprint,receipt,digest,new Date().toISOString());
      return [saved];
    });
  }
  return {find,get,list,inputs,result,keep};
}
