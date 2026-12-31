import {framesForAtlas,looks,planAtlas} from '../figure/atlas.mjs';
import {readFigure} from '../figure/recipe.mjs';
import { createHash,randomUUID } from 'node:crypto';
import { StudioError,choice,required } from '../studio-fields.mjs';
import { compileSheet,decisions } from './spec.mjs';

export const actorAtlasSchema=`
  CREATE TABLE IF NOT EXISTS figure_atlas(
    take TEXT NOT NULL REFERENCES figure_take(id),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    sheet TEXT UNIQUE NOT NULL REFERENCES frame_sheet(id),
    PRIMARY KEY(take,settings)
  ) STRICT;
  PRAGMA user_version=189;
`;

export const frameSchema=`
  CREATE TABLE IF NOT EXISTS frame_sheet (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    source_id TEXT NOT NULL REFERENCES library_version(id),
    family TEXT NOT NULL REFERENCES frame_sheet(id),
    parent TEXT REFERENCES frame_sheet(id),
    version INTEGER NOT NULL CHECK(version>0),
    settings TEXT NOT NULL CHECK(json_valid(settings)),
    stamp TEXT NOT NULL,
    created TEXT NOT NULL,
    UNIQUE(family,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS project_frame_sheet ON frame_sheet(project_id,family);
  CREATE TABLE IF NOT EXISTS frame_result (
    sheet_id TEXT PRIMARY KEY REFERENCES frame_sheet(id),
    report TEXT NOT NULL CHECK(json_valid(report))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS frame_output (
    sheet_id TEXT NOT NULL REFERENCES frame_result(sheet_id),
    cell INTEGER NOT NULL,
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    PRIMARY KEY(sheet_id,cell)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS frame_review (
    sheet_id TEXT NOT NULL,
    cell INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('keep','redo','drop')),
    note TEXT NOT NULL,
    PRIMARY KEY(sheet_id,cell),
    FOREIGN KEY(sheet_id,cell) REFERENCES frame_output(sheet_id,cell)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS frame_example (
    project_id TEXT NOT NULL REFERENCES project(id),
    source_id TEXT NOT NULL REFERENCES library_version(id),
    music TEXT NOT NULL REFERENCES library_version(id),
    effect TEXT NOT NULL REFERENCES library_version(id),
    PRIMARY KEY(project_id,source_id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS frame_cut (
    sheet_id TEXT NOT NULL REFERENCES frame_sheet(id),
    selection TEXT NOT NULL,
    cut_id TEXT NOT NULL UNIQUE REFERENCES content_cut(id),
    PRIMARY KEY(sheet_id,selection)
  ) STRICT;
  PRAGMA user_version=117;
`;

export function reviewKey(saved){
  return createHash('sha256').update(JSON.stringify([saved.stamp,
    saved.outputs.map(f=>[f.cell,f.id,f.sha256]),saved.reviews])).digest('hex');
}

export function keptPanels(saved){
  const keep=new Set(saved.reviews.filter(r=>r.status==='keep').map(r=>r.cell));
  return saved.mode==='panels'?saved.sheet.parts.filter(p=>keep.has(p.cell)).map(p=>({
    ...p,file:saved.outputs.find(f=>f.cell===p.cell),end:Math.round(p.frames*1000/saved.sheet.plan.fps)
  })):[];
}

// Rewording a review does not start another cut. The sheet fixes the trims and order.
export const cutKey=saved=>JSON.stringify(keptPanels(saved).map(p=>p.cell));
const identify=value=>{
  if(typeof value!=='string'||!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(value))
    throw new StudioError('Choose a saved sheet.');
  return value;
};
const requireState=(ok,why)=>{if(!ok)throw new StudioError(why,409)};
const assets=`FROM library_version v JOIN library_asset a ON v.asset_id=a.id
  LEFT JOIN project_library_version p ON p.version_id=v.id AND p.project_id=?`;
const source=`a.kind,a.title,v.id,v.id AS version_id,v.asset_id,v.filename,v.preview,v.size,v.sha256,
  v.credit,v.rights,v.label,p.project_id IS NOT NULL AS pinned`;
const select=`SELECT s.id,s.family,s.parent,s.version,s.created,s.stamp,s.source_id,
  s.settings->>'$.plan.title' AS title,s.settings->>'$.plan.mode' AS mode,r.report IS NOT NULL AS rendered`;
const from=`FROM frame_sheet s LEFT JOIN frame_result r ON r.sheet_id=s.id WHERE s.project_id=?`;
const formats=['video/mp4','video/webm','image/png','image/jpeg'];
const stampOf=(settings,file)=>createHash('sha256').update(JSON.stringify([
  settings,file.id,file.sha256,file.size,file.preview
])).digest('hex');
function compile(plan,media){
  try{return compileSheet(plan,media)}
  catch(error){throw new StudioError(error instanceof TypeError?'Check the source sheet.':error.message)}
}

export function frameSheets(db,write,project,saveVersion,pinVersion){
  const capeName=id=>'the-pass-at-dawn-'+createHash('sha256').update(id).digest('hex').slice(0,16)+'.mp4';
  const cloak={title:'The pass at dawn',label:'Cloak in the wind',tool:'GameBrain · Cloth simulation',
    credit:'GameBrain',rights:'Original GameBrain example.'};
  function capeMovie(projectId){
    project(projectId);
    const saved=db.prepare(`SELECT ${source} ${assets} WHERE v.filename=? AND v.tool=? AND v.credit=?
      AND v.preview='video/mp4' AND a.title=? AND v.label=? ORDER BY pinned DESC,v.rowid LIMIT 1`)
      .get(projectId,capeName(projectId),cloak.tool,cloak.credit,cloak.title,cloak.label);
    if(!saved)return;
    requireState(saved.pinned,'Pin The pass at dawn in the original project again to resume this example.');
    return [saved];
  }
  function file(projectId,id){
    const row=db.prepare(`SELECT ${source} ${assets} WHERE v.id=?`).get(projectId,id);
    requireState(row&&formats.includes(row.preview),'Use a PNG, JPEG, WebM or MP4 from this project.');
    return row;
  }
  function pins(projectId){
    project(projectId);
    return db.prepare(`SELECT ${source} ${assets} WHERE p.project_id IS NOT NULL AND v.preview IN (?,?,?,?)
      ORDER BY a.title COLLATE NOCASE,v.rowid DESC`).all(projectId,...formats);
  }
  function example(projectId,snapshot,title,label,tool){
    const existing=db.prepare(`SELECT ${source} ${assets} WHERE p.project_id IS NOT NULL
      AND v.sha256=? AND v.preview=? LIMIT 1`).get(projectId,snapshot.sha256,snapshot.preview);
    if(existing)return {assetId:existing.asset_id,versionId:existing.id};
    const pin=saveVersion(null,{title:'Wick · '+title,label,tool:'GameBrain · '+tool,
      credit:'GameBrain',rights:'Original GameBrain example.'},snapshot);
    pinVersion(projectId,pin.versionId);
    return pin;
  }
  function open(projectId,id){
    const row=db.prepare(`${select},s.settings,r.report ${from} AND s.id=?`).get(projectId,identify(id));
    if(!row)throw new StudioError('Sheet not found in this project.',404);
    const {settings,report,...info}=row,original=file(projectId,info.source_id);
    requireState(stampOf(settings,original)===info.stamp,'Check the source and sheet backup.');
    const {plan,media}=JSON.parse(settings);
    const outputs=db.prepare(`SELECT o.cell,${source} ${assets} JOIN frame_output o ON v.id=o.version_id
      WHERE o.sheet_id=? ORDER BY o.rowid`).all(projectId,id);
    const reviews=db.prepare('SELECT cell,status,note FROM frame_review WHERE sheet_id=? ORDER BY cell').all(id);
    return {...info,file:original,sheet:compile(plan,media),outputs,reviews,report:report&&JSON.parse(report)};
  }
  function ready(projectId,id,stamp){
    const saved=open(projectId,id);
    requireState(saved.stamp===stamp&&saved.file.pinned,'Reopen this exact sheet with its original source pinned.');
    return saved;
  }
  function insert(projectId,input){
    project(projectId);
    const id=identify(input?.id),parent=input.parent?identify(input.parent):null;
    const {plan,media}=compile(input,input.media);
    const original=file(projectId,plan.source);
    requireState(original.pinned&&original.kind===media.kind,'Choose a source pinned in this project.');
    const settings=JSON.stringify({plan,media}),stamp=stampOf(settings,original);
    const exists=db.prepare('SELECT stamp,parent,project_id FROM frame_sheet WHERE id=?').get(id);
    if(exists){
      requireState(exists.stamp===stamp&&exists.parent===parent&&exists.project_id===projectId,'Reopen the current sheet before revising it.');
      return open(projectId,id);
    }
    const previous=parent&&open(projectId,parent);
    if(previous){
      requireState(previous.source_id===plan.source&&previous.mode===plan.mode,'Start another sheet for a different source or type.');
      requireState(!db.prepare('SELECT 1 FROM frame_sheet WHERE parent=?').get(parent),'A newer version exists. Open it to edit.');
    }
    db.prepare('INSERT INTO frame_sheet VALUES(?,?,?,?,?,?,?,?,?)').run(id,projectId,original.id,
      previous?.family??id,parent,(previous?.version??0)+1,settings,stamp,new Date().toISOString());
    return open(projectId,id);
  }
  function spriteSource(projectId,take,options){
    const row=db.prepare(`SELECT a.sheet FROM figure_atlas a JOIN figure_take t ON t.id=a.take
      JOIN frame_sheet f ON f.id=a.sheet WHERE t.project_id=? AND f.project_id=t.project_id AND a.take=? AND a.settings=?`)
      .get(projectId,take,JSON.stringify(options));
    return row?open(projectId,row.sheet):null;
  }
  function keepSprites(projectId,take,settings,snapshot){
    return write(()=>{
      const actor=db.prepare('SELECT settings FROM figure_take WHERE id=? AND project_id=?').get(take,projectId);
      requireState(actor,'Choose a saved performance from this project.');
      const atlas=planAtlas(readFigure(JSON.parse(actor.settings)),settings);
      requireState(!spriteSource(projectId,take,atlas.options),'Already saved. Reopen the sheet from this performance.');
      const {width,height,rows,columns,title,pivotX,pivotY,options}=atlas;
      requireState(snapshot.kind==='image'&&snapshot.preview==='image/png'&&snapshot.filename==='player.png',
        'Check the rendered sprite sheet.');
      const pin=saveVersion(null,{title:'Sprites · '+title,label:looks[options.look]+' · '+options.size+' px',
        tool:'GameBrain · Performance Studio',credit:'Studio creator',rights:'Generated from a private actor. Review sources before release.'},snapshot);
      pinVersion(projectId,pin.versionId);
      const states=framesForAtlas(atlas);
      const saved=insert(projectId,{id:randomUUID(),source:pin.versionId,media:{kind:'image',width,height},mode:'sprites',
        title,rows,columns,pivotX,pivotY,states,expected:states.map(state=>state.name)});
      db.prepare('INSERT INTO figure_atlas VALUES(?,?,?)').run(take,JSON.stringify(options),saved.id);
      return {...pin,sheet:saved.id};
    });
  }
  return {
    open,pins,ready,spriteSource,keepSprites,capeName,capeMovie,
    saveCape(projectId,snapshot){
      return write(()=>{
        requireState(!capeMovie(projectId)&&snapshot.filename===capeName(projectId)&&snapshot.preview==='video/mp4',
          'Open the existing cloak study again.');
        const saved=saveVersion(null,cloak,snapshot);
        pinVersion(projectId,saved.versionId);
        return [saved];
      });
    },
    actorForSheet(projectId,family){
      return db.prepare(`SELECT a.take FROM figure_atlas a JOIN figure_take t ON t.id=a.take
        WHERE t.project_id=? AND a.sheet=?`).get(projectId,family)?.take??null;
    },
    spriteSheets(projectId,take){
      return db.prepare(`SELECT a.sheet,a.settings FROM figure_atlas a JOIN frame_sheet s ON s.id=a.sheet
        JOIN figure_take t ON t.id=a.take WHERE t.project_id=? AND s.project_id=t.project_id AND a.take=?
        ORDER BY a.rowid DESC LIMIT 12`).all(projectId,take).map(({sheet,settings})=>({sheet,options:JSON.parse(settings)}));
    },
    linkedCut(projectId,saved){
      return db.prepare(`SELECT c.cut_id FROM frame_cut c JOIN content_cut t ON t.id=c.cut_id
        WHERE t.project_id=? AND c.sheet_id=? AND c.selection=?`).get(projectId,saved.id,cutKey(saved))?.cut_id;
    },
    list(projectId){
      project(projectId);
      return db.prepare(`${select} ${from} AND NOT EXISTS(SELECT 1 FROM frame_sheet n WHERE n.parent=s.id) ORDER BY s.rowid DESC`).all(projectId);
    },
    history(projectId,id){
      const {family}=open(projectId,id);
      return db.prepare(`${select} ${from} AND s.family=? ORDER BY s.version DESC`).all(projectId,family);
    },
    sample(projectId,snapshot){
      return write(()=>example(projectId,snapshot,'Night courier','16 poses','Sprite sheet'));
    },
    exampleMovie(projectId){
      const sample=db.prepare(`SELECT e.source_id,e.music,e.effect FROM frame_example e
        JOIN project_library_version p ON p.project_id=e.project_id AND p.version_id=e.source_id
        JOIN project_library_version m ON m.project_id=e.project_id AND m.version_id=e.music
        JOIN project_library_version s ON s.project_id=e.project_id AND s.version_id=e.effect
        WHERE e.project_id=? ORDER BY e.rowid DESC LIMIT 1`).get(projectId);
      if(!sample)return;
      const pinned=db.prepare(`SELECT ${source} ${assets} WHERE p.project_id IS NOT NULL AND v.id=?`);
      return [sample.source_id,sample.music,sample.effect].map(id=>pinned.get(projectId,id));
    },
    movie(projectId,[snapshot,music,effect]){
      return write(()=>{
        const picture=example(projectId,snapshot,'Special delivery','Four shots','Animated panels');
        const score=example(projectId,music,'Mail by moonlight','Music · 12 seconds','Original score');
        const sound=example(projectId,effect,'Wind and chimes','Effects · 12 seconds','Sound design');
        db.prepare(`INSERT INTO frame_example VALUES(?,?,?,?) ON CONFLICT(project_id,source_id)
          DO UPDATE SET music=excluded.music,effect=excluded.effect`)
          .run(projectId,picture.versionId,score.versionId,sound.versionId);
        return [picture,score,sound];
      });
    },
    soundtrack(projectId,saved){
      const kept=keptPanels(saved);
      const {plan}=saved.sheet;
      if(plan.fps!==24||plan.columns!==2||plan.rows!==2||kept.length!==4||
        !kept.every((p,i)=>p.cell===i+1&&p.from===0&&p.to===72))return [];
      const row=db.prepare('SELECT music,effect FROM frame_example WHERE project_id=? AND source_id=?')
        .get(projectId,saved.file.id);
      if(!row)return [];
      const pinned=db.prepare(`SELECT ${source} ${assets} WHERE p.project_id IS NOT NULL
        AND v.id=? AND v.preview='audio/wav'`);
      const files=['music','effect'].map(kind=>({...pinned.get(projectId,row[kind]),cue:kind}));
      return files.every(f=>f.id)?files:[];
    },
    save(projectId,input){return write(()=>insert(projectId,input));},
    finish(projectId,id,stamp,snapshots,report){
      return write(()=>{
        const saved=ready(projectId,id,stamp);
        if(saved.outputs.length){
          for(const o of saved.outputs)pinVersion(projectId,o.id);
          return saved.outputs.map(f=>({assetId:f.asset_id,versionId:f.id}));
        }
        const panels=saved.mode==='panels';
        const parts=panels?saved.sheet.parts:[{cell:0,label:'Sprite sheet'}];
        requireState(snapshots.length===parts.length&&snapshots.every(f=>f.preview===(panels?'video/mp4':'image/png')),
          'The finished set is incomplete. Check the source and try again.');
        db.prepare('INSERT INTO frame_result VALUES (?,?)').run(id,JSON.stringify(report));
        return parts.map(({cell,label},i)=>{
          const result=saveVersion(null,{title:(saved.title+' · '+label).slice(0,120),
            label:'Sheet v'+saved.version+(cell?' · Panel '+cell:' · Atlas'),credit:saved.file.credit,rights:saved.file.rights,
            tool:'GameBrain · Panels and sprites'},snapshots[i]);
          db.prepare('INSERT INTO frame_output VALUES (?,?,?)').run(id,cell,result.versionId);
          pinVersion(projectId,result.versionId);
          return result;
        });
      });
    },
    review(projectId,id,stamp,items){
      return write(()=>{
        const saved=ready(projectId,id,stamp);
        requireState(saved.outputs.length&&saved.outputs.every(o=>o.pinned),'Pin every finished item before reviewing this sheet.');
        const cells=new Set(saved.outputs.map(o=>o.cell));
        if(!Array.isArray(items)||items.length!==cells.size)throw new StudioError('Review each result once.');
        for(const item of items){
          if(!cells.delete(item?.cell))throw new StudioError('Review each result once.');
          const status=choice(item.status,decisions,'a review decision');
          const reason=required(item.note,'Review note',240);
          db.prepare(`INSERT INTO frame_review VALUES (?,?,?,?) ON CONFLICT(sheet_id,cell)
            DO UPDATE SET status=excluded.status,note=excluded.note`).run(id,item.cell,status,reason);
        }
      });
    }
  };
}
