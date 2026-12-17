import { createHash } from 'node:crypto';
import { StudioError, required } from './studio-fields.mjs';
import { editPassage, normalizedScene, passage, passageInfo } from './story-passages.mjs';
import { isStoryBuild, readStory, storyGame, storyPlayerVersion } from './story-game.mjs';
import { webBuildFingerprint } from './web-build.mjs';
import { proposedScene, sceneLines } from './story-direction.mjs';

// One private destination for a reviewed suggestion. Never embed a mission,
// editorial note or specialist name in the game data or storyboard content.
export const storyEditSchema=`
  CREATE TABLE IF NOT EXISTS story_change (
    mission_id TEXT PRIMARY KEY REFERENCES mission(id),
    request_hash TEXT NOT NULL,
    changed INTEGER NOT NULL CHECK(changed IN (0,1)),
    saved_line TEXT NOT NULL CHECK(length(saved_line) BETWEEN 1 AND 380),
    revision_id TEXT UNIQUE REFERENCES revision(id),
    storyboard_id TEXT,
    version INTEGER,
    UNIQUE(storyboard_id,version),
    FOREIGN KEY(storyboard_id,version) REFERENCES storyboard_version(storyboard_id,version),
    CHECK ((revision_id IS NOT NULL AND storyboard_id IS NULL AND version IS NULL)
        OR (revision_id IS NULL AND storyboard_id IS NOT NULL AND version IS NOT NULL))
  ) STRICT;
  PRAGMA user_version = 112;
`;

const stamp=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const changed=()=>new StudioError('The original or the suggestion changed. Reopen the continuity check.',409);
const processed=()=>new StudioError('This check already has a saved copy. Open that copy to continue.',409);

export function storyDestination(db,projectId,missionId) {
  return db.prepare(`SELECT c.revision_id,c.storyboard_id,c.version,c.changed,c.saved_line FROM story_change c
    JOIN mission m ON m.id=c.mission_id WHERE m.project_id=? AND m.id=?`).get(projectId,missionId);
}

// Explain a save before opening an editor. The source is an immutable
// illustrated game or the exact placement in the newest storyboard.
export function canContinueStory(db,projectId,missionId,report) {
  const saved=storyDestination(db,projectId,missionId);
  const {check,draft,stale}=report;
  const {place,game,medium,scene}=check;
  if (saved) return {saved:{...saved,shot:place.key.split('/')[3]}};
  if (stale || !draft) return;
  if (game) return {kind:'play',caption:passageInfo(game.field).label};
  if (place.kind!=='board' || medium!=='film') return;
  const [,id,version,shotId]=place.key.split('/');
  const latest=db.prepare(`SELECT v.version,v.content FROM storyboard_version v JOIN storyboard b ON b.id=v.storyboard_id
    WHERE b.id=? AND b.project_id=? ORDER BY v.version DESC LIMIT 1`).get(id,projectId);
  if (!latest || latest.version!==Number(version)) return {reason:'The storyboard has a newer version. Check the current shot to try a change.'};
  const shot=JSON.parse(latest.content).shots.find(s=>s.id===shotId);
  if (!shot || normalizedScene(shot.picture)!==scene) return {reason:'This discussion used different wording. Start from the saved shot to carry a new line back.'};
  return {kind:'film',caption:shot.title};
}

const requestHash=fields=>stamp([fields.token,fields.line,fields.label??null]);

export function createStoryEdits({db,write,missions,storyboards,webBuild,insertRevision}) {
  function origin(projectId,target) {
    const isRevision=target.kind==='play';
    const row=db.prepare(`SELECT c.mission_id,c.changed FROM story_change c JOIN mission m ON m.id=c.mission_id
      WHERE m.project_id=? AND ${isRevision?'c.revision_id=?':'c.storyboard_id=? AND c.version=?'}`)
      .get(projectId,target.id,...(isRevision?[]:[target.version]));
    return row;
  }

  function plans(projectId,missionId) {
    const {storyCheck:report}=missions.details(projectId,missionId);
    if (!report?.draft || report.stale || !report.destination?.kind) throw changed();
    const {check,draft,writerTask,review,destination}=report;
    const {game,scene}=check;
    const limit=game?passageInfo(game.field).limit:380;
    const original=sceneLines(scene)[draft.line];
    const space=limit-(scene.length-original.length);
    if (space<=0) throw changed();
    const token=stamp([projectId,missionId,check,draft,review,writerTask]);
    return {kind:destination.kind,caption:destination.caption,check,draft,original,space,token,review};
  }

  function replacement(plan,fields) {
    if (fields.token!==plan.token) throw changed();
    const value=required(fields.line,'Replacement line',plan.space);
    if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value) || value===plan.original.trim()) {
      throw new StudioError('Use a single new line. Return to the check to keep the original.');
    }
    const text=proposedScene(plan.check.scene,{line:plan.draft.line,replacement:value});
    return {text,edited:value!==plan.draft.replacement};
  }

  function prior(projectId,missionId,fields) {
    const row=storyDestination(db,projectId,missionId);
    if (!row) return;
    const {request_hash}=db.prepare('SELECT request_hash FROM story_change WHERE mission_id=?').get(missionId);
    if (request_hash!==requestHash(fields)) throw processed();
    return row;
  }

  function record(projectId,missionId,fields,edited,{revision=null,board=null,version=null}) {
    db.prepare(`INSERT INTO story_change (mission_id,request_hash,changed,saved_line,revision_id,storyboard_id,version)
        VALUES (?,?,?,?,?,?,?)`).run(missionId,requestHash(fields),Number(edited),fields.line.trim(),revision,board,version);
    return storyDestination(db,projectId,missionId);
  }

  function saveShot(projectId,missionId,fields) {
    return write(()=>{
      const result=prior(projectId,missionId,fields);
      if (result) return result;
      const plan=plans(projectId,missionId);
      if (plan.kind!=='film' || fields.label!==undefined) throw changed();
      const {text,edited}=replacement(plan,fields);
      const [,id,v,shotId]=plan.check.place.key.split('/');
      const version=storyboards.changePicture(projectId,id,Number(v),shotId,text);
      return record(projectId,missionId,fields,edited,{board:id,version});
    });
  }

  async function saveGame(projectId,missionId,fields,webBuilds,checkSession) {
    if (!webBuilds) throw new StudioError('Configure the private browser game archive.',409);
    const already=prior(projectId,missionId,fields);
    if (already) return already;
    const plan=plans(projectId,missionId);
    if (plan.kind!=='play') throw changed();
    const {text,edited}=replacement(plan,fields);
    const {game,scene,place}=plan.check;
    const [,id]=place.key.split('/');
    const build=webBuild(id);
    if (!build || !isStoryBuild(build) || webBuildFingerprint(build)!==game.manifest) throw changed();
    const story=await readStory(webBuilds,build);
    const item=passage(story,game.field);
    if (item.picture!==scene || game.action && item.action!==game.action) throw changed();
    const updated=editPassage(story,game.field,text);
    const content=Buffer.from(storyGame(updated));
    const source=build.files[0].sha256;
    const expected=createHash('sha256').update(content).digest('hex');
    const label=required(fields.label,'Revision label',80);
    // An overlapping retry must release its unused assembly. Throw inside the
    // retain callback so the archive discards that temporary build.
    const duplicated=new Error('This game was already saved.');
    try {
      return await webBuilds.assemble([{path:'index.html',content}],async candidate=>{
        // Storage runs outside SQLite. Check both archives before the final
        // session, review and source checks in the write transaction.
        await webBuilds.verify(build);
        await webBuilds.verify(candidate);
        return write(()=>{
          checkSession();
          if (prior(projectId,missionId,fields)) throw duplicated;
          const verified=plans(projectId,missionId);
          if (verified.token!==plan.token || candidate.files.length!==1 || candidate.files[0].path!=='index.html' ||
              candidate.files[0].sha256!==expected) throw changed();
          const revision=insertRevision(projectId,{label,destination:'browser',notes:'Private copy of a choice game. Playtest before release.'},
            null,null,{...candidate,storyEdit:{revisionId:id,sha256:source,storyVersion:storyPlayerVersion(updated),
              ...(build.storyEdit?.briefId && {briefId:build.storyEdit.briefId})}});
          return record(projectId,missionId,fields,edited,{revision});
        });
      });
    } catch (error) {
      if (error!==duplicated) throw error;
      return prior(projectId,missionId,fields);
    }
  }
  return {plans,origin,saveShot,saveGame};
}
