import {StudioError} from '../studio-fields.mjs';

// The source relationship is private to the project that made the selection.
// The new stereo version stands on its own if the original is later unpinned.
export const voiceExcerptSchema=`
  CREATE TABLE IF NOT EXISTS library_voice_excerpt(
    version_id TEXT PRIMARY KEY REFERENCES library_version(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    original TEXT NOT NULL REFERENCES library_version(id),
    first_sample INTEGER NOT NULL CHECK(first_sample>=0),
    after_sample INTEGER NOT NULL CHECK(after_sample<=2880000 AND after_sample-first_sample BETWEEN 4800 AND 1440000),
    CHECK(version_id<>original)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS project_voice_excerpts ON library_voice_excerpt(project_id,original);
  PRAGMA user_version=253;
`;

export function voiceExcerpts(db,write,saveVersion,pinVersion){
  function sources(project){
    const rows=db.prepare(`SELECT x.version_id AS derived,x.original AS id,a.title,
        x.first_sample AS start,x.after_sample AS end
      FROM library_voice_excerpt x
      JOIN project_library_version p ON x.original=p.version_id AND x.project_id=p.project_id
      JOIN project_library_version c ON x.version_id=c.version_id AND x.project_id=c.project_id
      JOIN library_version v ON v.id=x.original JOIN library_asset a ON a.id=v.asset_id
      WHERE x.project_id=?`).all(project);
    return new Map(rows.map(({derived,...row})=>[derived,row]));
  }
  function insert(project,{title,take,start,end},snapshot){
    const original=take.version_id;
    const row=db.prepare(`SELECT v.credit,v.rights,v.source FROM project_library_version p
      JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
      WHERE p.project_id=? AND v.id=? AND v.sha256=? AND a.kind='audio'`).get(project,original,take.sha256);
    if(!row)throw new StudioError('Restore the pinned voice before saving this selection.',409);
    const prior=db.prepare(`SELECT v.asset_id AS assetId,v.id AS versionId FROM library_voice_excerpt x
      JOIN library_version v ON v.id=x.version_id JOIN library_asset a ON v.asset_id=a.id
      WHERE x.project_id=? AND x.original=? AND x.first_sample=? AND x.after_sample=?
        AND a.title=? AND v.sha256=? LIMIT 1`).get(project,original,start,end,title,snapshot.sha256);
    if(prior){
      pinVersion(project,prior.versionId);
      return prior;
    }
    const label='Voice selection · 48 kHz · '+((end-start)/48000).toFixed(3)+' s';
    const saved=saveVersion(null,{...row,title,label,tool:'GameBrain · Sound edit',
      rights:row.rights||'Private voice selection. Check permissions and credit before release.'},snapshot);
    db.prepare('INSERT INTO library_voice_excerpt VALUES(?,?,?,?,?)').run(saved.versionId,project,original,start,end);
    pinVersion(project,saved.versionId);
    return saved;
  }
  function saveSet(project,items,files){
    if(!items.length||files.length!==items.length)throw new StudioError('Choose the recordings to keep.');
    return write(()=>items.map((item,i)=>insert(project,item,files[i])));
  }
  function save(project,item,file){
    return saveSet(project,[item],[file])[0];
  }
  // Resolve timing only. The selected WAV is independent of its parent's
  // pin and media. Follow an edit of an edit in the same project, adding
  // samples before rounding so repeated short trims never drift.
  function window(project,take){
    const parent=db.prepare(`SELECT x.original AS version_id,v.sha256,x.first_sample AS start,x.after_sample AS end
      FROM library_voice_excerpt x JOIN library_version v ON v.id=x.original
      JOIN library_version child ON child.id=x.version_id
      WHERE x.project_id=? AND x.version_id=? AND child.sha256=?`);
    const seen=new Set();
    let start=0,count;
    while(!seen.has(take.version_id)){
      seen.add(take.version_id);
      const row=parent.get(project,take.version_id,take.sha256);
      if(!row)return {take,start,count};
      count??=row.end-row.start;
      if(start+count>row.end-row.start)break;
      start+=row.start;
      take=row;
    }
    throw new StudioError('Check the source of this voice selection.',409);
  }
  return {sources,save,saveSet,window};
}
