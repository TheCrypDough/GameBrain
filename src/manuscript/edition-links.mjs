import {currentRelease} from '../release-targets.mjs';
import {activeHold} from '../moderation-store.mjs';
import {filmPreview} from '../film-feedback.mjs';
import {storyPathApproval} from '../story-lab/paths.mjs';

// Work forwards from exact approvals, never project titles, filenames or
// generated prose. A continuation can use the same take on both sides.
function interactive(db,p,scenes,movies,collect){
  const pins=new Map(),byId=new Map(),cues=new Map();
  for(const scene of scenes){
    byId.set(scene.id,scene);
    for(const id of scene.approvals)pins.set(storyPathApproval(scene.id,id),{scene,id});
    for(const cue of scene.cues)cues.set(cue.id,{scene,id:cue.review});
  }
  if(!pins.size)return;
  const builds=db.prepare(`SELECT v.id,json_extract(w.build,'$.storyPaths') AS paths,
      json_extract(w.build,'$.playableFilm.studioSource') AS source,
      json_type(w.build,'$.playableFilm') IS NOT NULL AS movie
    FROM revision v JOIN revision_web_build w ON v.id=w.revision_id
    WHERE v.project_id=? AND (source IS NOT NULL OR paths IS NOT NULL) ORDER BY v.rowid DESC`);
  for(const row of builds.iterate(p)){
    if(row.paths){
      const paths=JSON.parse(row.paths);
      for(const [part,where] of [['opening','Opening'],['left','After A'],['right','After B']]){
        const match=pins.get(paths[part]);
        if(!match)continue;
        const kind=row.movie?'Playable movie':paths.format==='reading-v1'?'Playable reading':'Game';
        collect(row.id,kind,where,match.scene,match.id);
      }
      continue;
    }
    if(typeof row.source!=='string')continue;
    const [format,anchor,param,,cutReview]=row.source.split('.');
    const director=format==='director'?cues.get(anchor):null;
    const scene=format==='director'?director?.scene:byId.get(anchor);
    const review=director?.id??(format==='cut'?cutReview:param);
    if(!scene||!scene.approvals.has(review))continue;
    // Studio validates the stored receipt, including Director frames,
    // both printed endings and the original take, before linking back.
    const desk=movies.desk(p,row.id);
    if(!desk)continue;
    const part={paths:'Joined choices',director:'Director',cut:'Film opening',take:'Choice'}[format];
    collect(row.id,'Playable movie',part+(desk.frame!=null?' · F'+desk.frame:''),scene,review,desk.changed==='film');
  }
}

// A storyboard rough cut and a printed film used as a clip are different
// relationships. Only follow a Studio render that produced this preview.
function standalone(db,p,boards,prints,collect){
  if(!boards.size&&!prints.size)return;
  // A cut can change after its premiere. The render keeps its own clip list.
  const byRender=db.prepare(`SELECT json_extract(j.input,'$.clips') AS clips,
      json_extract(j.input,'$.storyboard.id') AS board,json_extract(j.input,'$.storyboard.version') AS version
    FROM local_job j WHERE j.id=? AND j.provider='ffmpeg'`);

  const previews=db.prepare(`SELECT v.id FROM revision v JOIN revision_preview r ON r.revision_id=v.id
    WHERE v.project_id=? ORDER BY v.rowid DESC`);
  for(const {id} of previews.iterate(p)){
    const {render}=filmPreview(db,p,id);
    const cut=render&&byRender.get(render.id);
    if(!cut?.clips)continue;
    if(boards.has(cut.board)){
      const {scene,review}=boards.get(cut.board);
      const title=db.prepare("SELECT json_extract(content,'$.title') AS title FROM storyboard_version WHERE storyboard_id=? AND version=?")
        .get(cut.board,cut.version)?.title;
      if(title)
        collect(id,'Film',title+' · Board v'+cut.version,scene,review);
    }
    const ids=new Set(JSON.parse(cut.clips).map(clip=>clip.version_id));
    for(const version_id of ids){
      const clip=prints.get(version_id);
      if(clip)collect(id,'Film',clip.label,clip.scene,clip.review);
    }
  }
}

// A branching movie stores the private revision IDs used in its cut. Reuse
// these exact links even if a newer performance has the same title or cast.
function stagedEditions(db,p,stages,collect){
  if(!stages.size)return;
  const sources=new Map();
  const saved=db.prepare(`SELECT v.id,w.build->>'$.inside.take' AS actor,w.build->>'$.inside.scene' AS stage,
      w.build->>'$.inside.settings.at' AS handoff
    FROM revision v JOIN revision_web_build w ON w.revision_id=v.id
    WHERE v.project_id=? AND w.build->>'$.provenance.source'='interactive-scene'`);
  for(const {id,actor,stage,handoff} of saved.iterate(p)){
    const s=stages.get(stage);
    if(!s||s.take!==actor)continue;
    sources.set(id,s);
    collect(id,'Playable 3D film',s.label+' · F'+handoff,s.scene,s.review,false,
      '/actors/'+actor+'/stage/'+stage+'/inside?revision='+id);
  }
  if(!sources.size)return;
  const movies=db.prepare(`SELECT v.id,r.key,r.value->>'$.id' AS source
    FROM revision v JOIN revision_web_build w ON w.revision_id=v.id,
      json_each(w.build,'$.branchFilm.rows') r
    WHERE v.project_id=? AND w.build->>'$.provenance.source'='branching-film'
    ORDER BY v.rowid DESC,r.key`);
  for(const {id,key,source} of movies.iterate(p)){
    const s=sources.get(source);
    if(s)collect(id,'Branching 3D film','Part '+(key+1)+' · '+s.label,s.scene,s.review,false,
      '/branching-film?revision='+id);
  }
}

export function passageEditions(db,p,scenes,boards,prints,movies,stages){
  const work=new Map();
  const collect=(revision,kind,part,scene,approval,filmChanged=false,edit)=>{
    if(!work.has(revision))work.set(revision,{kind,sources:[],...(edit&&{edit})});
    work.get(revision).sources.push({part,take:scene?.id,version:scene?.version,title:scene?.title,
      changed:!!scene&&scene.current!==approval,filmChanged});
  };
  interactive(db,p,scenes,movies,collect);
  stagedEditions(db,p,stages,collect);
  standalone(db,p,boards,prints,collect);
  if(!work.size)return [];
  const editions=[];
  const rows=db.prepare(`SELECT v.id,v.label,w.decision,${activeHold('v.id')} IS NOT NULL AS held,
      EXISTS(SELECT 1 FROM release r JOIN listing l ON r.project_id=l.project_id
        JOIN release parent ON parent.id=l.release_id
        WHERE r.revision_id=v.id AND r.withdrawn_at IS NULL AND parent.withdrawn_at IS NULL
        AND ${activeHold('parent.revision_id')} IS NULL AND ${currentRelease}) AS listed,
      EXISTS(SELECT 1 FROM release r WHERE r.revision_id=v.id AND r.withdrawn_at IS NULL) AS released,
      EXISTS(SELECT 1 FROM release r WHERE r.revision_id=v.id) AS history
    FROM revision v LEFT JOIN review w ON w.revision_id=v.id WHERE v.project_id=? ORDER BY v.rowid DESC`);
  for(const row of rows.iterate(p)){
    const match=work.get(row.id);
    if(!match)continue;
    const state=row.held?'On hold':row.listed?'Currently listed':row.released?'Earlier release':row.history?'Withdrawn':
      row.decision==='accepted'?'Accepted · Unpublished':row.decision==='changes'?'Changes requested':'Awaiting review';
    editions.push({id:row.id,label:row.label,state,...match});
  }
  return editions;
}
