import {createHash} from 'node:crypto';
import {missingPins} from '../library-restore.mjs';
import {feedbackBook} from './feedback-store.mjs';
import {StudioError} from '../studio-fields.mjs';
import {canInspectLibraryImage} from '../library-files.mjs';
import {formats,neat,validChoices} from './model.mjs';

export const coverTrialSchema=`
  CREATE TABLE IF NOT EXISTS cover_trial(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL CHECK(version>0), record TEXT NOT NULL CHECK(json_valid(record)),
    digest TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(project_id,version)
  ) STRICT;
  PRAGMA user_version=154;
`;
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
const check=(ok,error,status=400)=>{if(!ok)throw new StudioError(error,status)};
const missing='Reopen this comparison with all its original pictures pinned.';
const seal=({project_id,id,version,record})=>createHash('sha256')
  .update(JSON.stringify([project_id,id,version,record])).digest('hex');
const clean=text=>typeof text==='string'&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(text);
const coord=n=>Number.isFinite(n)&&n>=0&&n<=1;

export function coverTrials(db,write,art){
  function files(p,cards){
    check(validChoices(cards),'Choose two to four different picture and title combinations, up to 100 characters per title.');
    return cards.map((card,index)=>{
      check(typeof card.version==='string'&&uuid.test(card.version),'Choose a pinned image.');
      const label='Option '+String.fromCharCode(65+index)+' needs its original project image. Re-pin that Library version before continuing.';
      let image;
      try{image=art.pinnedImage(p,card.version);}
      catch(e){if(e instanceof StudioError)throw new StudioError(label,409);throw e;}
      check(canInspectLibraryImage(image)&&image.sha256===card.sha256,label,409);
      return image;
    });
  }
  function normalize(p,value){
    const {id,format,cards,pick,note}=value??{};
    check(typeof id==='string'&&uuid.test(id),'Start another cover comparison.');
    check(typeof format==='string'&&Object.hasOwn(formats,format),'Check the cover format.');
    const images=files(p,cards);
    check(Number.isInteger(pick)&&pick>=0&&pick<cards.length,'Choose your cover.');
    check(clean(note)&&note.trim()&&note.length<=600,'Give a reason in up to 600 characters.');
    const items=cards.map(({title,point},index)=>{
      check(clean(title),'Check the title.');
      check(point===null||coord(point?.x)&&coord(point?.y),'Mark a point inside the picture.');
      const {id:version,sha256}=images[index];
      return {version,sha256,title:neat(title),point:point&&{x:point.x,y:point.y}};
    });
    return {id,format,cards:items,pick,note:note.trim()};
  }
  function readTrial(p,id){
    const row=db.prepare('SELECT * FROM cover_trial WHERE project_id=? AND id=?').get(p,id);
    check(row,missing,404);
    check(seal(row)===row.digest,'Check the saved comparison and backup.',409);
    return row;
  }
  function restore(p,id){
    const trial=JSON.parse(readTrial(p,id).record);
    return missingPins(db,p,trial.cards.map((card,i)=>['Option '+String.fromCharCode(65+i),card.version]));
  }
  function open(p,id){
    const row=readTrial(p,id);
    const data=normalize(p,JSON.parse(row.record));
    check(data.id===id,missing,409);
    return {...data,version:row.version};
  }
  return {open,restore,files,feedback:feedbackBook(db,write,open),options(p){
    return db.prepare(`SELECT v.id,v.asset_id,v.sha256,v.preview,v.size,v.label,a.title
      FROM project_library_version p JOIN library_version v ON v.id=p.version_id
      JOIN library_asset a ON a.id=v.asset_id WHERE p.project_id=? AND a.kind='image'
      ORDER BY p.rowid DESC`).all(p).filter(canInspectLibraryImage);
  },list(p){
    return db.prepare('SELECT id,version FROM cover_trial WHERE project_id=? ORDER BY version DESC').all(p);
  },save(p,data){
    return write(()=>{
      const clean=normalize(p,data),{id}=clean;
      const record=JSON.stringify(clean);
      const prior=db.prepare('SELECT project_id,record FROM cover_trial WHERE id=?').get(id);
      if(prior)check(prior.project_id===p&&prior.record===record,'Already saved. Reopen or start another test.',409);
      else{
        const {version}=db.prepare('SELECT coalesce(max(version),0)+1 AS version FROM cover_trial WHERE project_id=?').get(p);
        db.prepare('INSERT INTO cover_trial VALUES(?,?,?,?,?,?)')
          .run(id,p,version,record,seal({id,project_id:p,version,record}),new Date().toISOString());
      }
      return open(p,id);
    });
  }};
}
