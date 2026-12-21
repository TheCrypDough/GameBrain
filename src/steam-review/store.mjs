import {createHash,randomUUID} from 'node:crypto';
import {androidSteamFiles} from '../android-apk.mjs';
import {StudioError} from '../studio-fields.mjs';
import {clean,observations,compareDemo,survey,tests,attempts} from './form.mjs';

export const steamReviewSchema=`
  CREATE TABLE IF NOT EXISTS steam_review (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, created TEXT NOT NULL,
    record TEXT NOT NULL CHECK(json_valid(record)), digest TEXT NOT NULL,
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS steam_observation (
    id TEXT PRIMARY KEY, review_id TEXT NOT NULL REFERENCES steam_review(id),
    created TEXT NOT NULL, record TEXT NOT NULL CHECK(json_valid(record)),
    digest TEXT NOT NULL
  ) STRICT;
  PRAGMA user_version=146;
`;
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const now=()=>new Date().toISOString();
const invalid=()=>new StudioError('Reopen a saved Steam review for this game.',404);

function read(fn){
  try{return fn();}catch(error){throw new StudioError(error.message);}
}

function build(revision){
  const {id,label,platform,evidence:e}=revision;
  const apk=e.kind==='android-apk';
  const files=(apk?androidSteamFiles(e):e.artifacts).map(({path,bytes,sha256,symbolicLink})=>
    ({path,bytes,sha256,...(symbolicLink!==undefined&&{symbolicLink})}));
  const launcher=apk?e.applicationId:e.desktopLauncher?.appBundle??e.desktopLauncher?.path??e.unityDesktop?.launcher??e.executable;
  const info={id,label,platform,launcher:launcher??'',files:files.length,fingerprint:digest(files)};
  return {info,files};
}

function report(draft,proof,available,files,notes,currentInstall){
  const questions=[];
  const actions=[draft.one,draft.two,draft.three].filter(Boolean);
  if(!draft.feeling||new Set(actions.map(k=>k.toLowerCase())).size<3)questions.push('Identify the feeling and three distinct player actions.');
  if(!draft.history)questions.push('Record the dated source snapshot.');
  if(!draft.promise||!draft.assets)questions.push('Record the store promise and the matching store materials.');
  let next=questions.length?'idea':null;
  const section=survey(draft);
  if(section.questions.length)next??='inventory';
  questions.push(...section.questions);
  if(!proof?.info)questions.push('Select an accepted build for the intended platform.');
  else if(!available)questions.push('The build is no longer available. Choose a new accepted revision.');
  else if(!proof.info.launcher)questions.push('Confirm the launch target in an accepted export.');
  if(!draft.packageId||!draft.appId||!draft.branch||!draft.buildId||!draft.depotId||!draft.manifest)
    questions.push('Complete the package, branch and Steam identifiers for this depot.');
  if(!proof?.install)questions.push('Match the selected installation through the SteamPipe kit and save a new review.');
  else if(available&&!currentInstall)questions.push('The install record has changed. Save another review before testing.');
  const demo=draft.kind==='demo'&&available?compareDemo(draft,files):null;
  if(demo){
    if(!draft.allow||demo.unplanned.length||demo.missing.length)questions.push('Compare the intended demo file list with the build.');
    if(!draft.exclude||demo.blocked.length)questions.push('List content to withhold and inspect any matching files.');
    if(!draft.inside)questions.push('Check the contents of packed resources and executable data.');
  }
  if(questions.length)next??='target';
  for(const type of tests(draft)){
    const recent=notes.find(note=>note.type===type);
    if(recent?.outcome!=='pass')questions.push(attempts[type]+(recent?' · last result '+recent.outcome:' · no playtest recorded'));
  }
  return {section,questions,demo,next};
}

export function steamReviewBook(db,write,project,installs){
  function scope(p){
    if(project(p).media!=='game')throw invalid();
  }
  function head(p){
    return db.prepare('SELECT id,version,digest FROM steam_review WHERE project_id=? ORDER BY version DESC LIMIT 1').get(p);
  }
  function inspect(p,draft){
    if(!draft.revision)return null;
    const {info}=build(installs.candidate(p,draft.revision));
    const result=db.prepare(`SELECT checked_at,files FROM steam_install_check WHERE revision_id=? AND app_id=?
      AND depot_id=? AND build_id=? AND branch=? AND depot_manifest=? AND platform=? AND files=?`)
      .get(info.id,draft.appId,draft.depotId,draft.buildId,draft.branch,draft.manifest,info.platform,info.files);
    // Do not reuse a match after a newer check on the same platform
    // identifies another branch, build or version of this depot.
    if(result){
      const newer=db.prepare(`SELECT 1 FROM steam_install_check c JOIN revision r ON r.id=c.revision_id
        WHERE r.project_id=? AND c.app_id=? AND c.platform=? AND c.checked_at>=?
        AND (c.branch<>? OR c.build_id<>? OR (c.depot_id=? AND (c.depot_manifest<>? OR c.revision_id<>?)))
        LIMIT 1`).get(p,draft.appId,info.platform,result.checked_at,draft.branch,draft.buildId,draft.depotId,draft.manifest,info.id);
      if(!newer)return {info,install:{checkedAt:result.checked_at,files:result.files}};
    }
    return {info,install:null};
  }
  function history(p){
    scope(p);
    return db.prepare('SELECT id,version,created FROM steam_review WHERE project_id=? ORDER BY version DESC LIMIT 48').all(p);
  }
  function open(p,id){
    scope(p);
    const row=db.prepare('SELECT id,version,created,record,digest FROM steam_review WHERE project_id=? AND id=?').get(p,id);
    if(!row)throw invalid();
    const record=JSON.parse(row.record);
    if(digest([p,record])!==row.digest)throw invalid();
    const {draft,proof}=record;
    let available=false,files=[];
    if(proof){
      try{
        const current=build(installs.candidate(p,draft.revision));
        if(digest(current.info)===digest(proof.info)){available=true;files=current.files;}
      }catch(e){if(!(e instanceof StudioError)||e.status!==409)throw e;}
    }
    const notes=db.prepare('SELECT created,record,digest FROM steam_observation WHERE review_id=? ORDER BY rowid DESC').all(id).map(n=>{
      const data=JSON.parse(n.record);
      if(digest([id,data])!==n.digest)throw invalid();
      return {created:n.created,...data};
    });
    const currentInstall=!!(available&&proof.install&&digest(inspect(p,draft).install)===digest(proof.install));
    const summary=report(draft,proof,available,files,notes,currentInstall);
    return {id,version:row.version,created:row.created,digest:row.digest,latest:head(p).id===id,
      draft,proof,available,files,notes,currentInstall,...summary};
  }
  function save(p,parent,input){
    return write(()=>{
      scope(p);
      const draft=read(()=>clean(input));
      const record={draft,proof:inspect(p,draft)};
      const stamp=digest([p,record]),last=head(p);
      if(stamp===last?.digest)return last.id;
      if(parent!==(last?.id??''))throw new StudioError('A newer review has been saved. Open the latest one before editing.',409);
      const id=randomUUID();
      db.prepare('INSERT INTO steam_review VALUES(?,?,?,?,?,?)')
        .run(id,p,(last?.version??0)+1,now(),JSON.stringify(record),stamp);
      return id;
    });
  }
  function record(p,id,stamp,input,prior){
    return write(()=>{
      const saved=open(p,id);
      if(!saved.currentInstall||saved.digest!==stamp||!saved.latest)
        throw new StudioError('Save the current review with a matching install check first.',409);
      const data=read(()=>observations(saved.draft,input));
      const hash=digest([id,data]);
      const last=db.prepare('SELECT id,digest FROM steam_observation WHERE review_id=? ORDER BY rowid DESC LIMIT 1').get(id);
      if(last?.digest===hash)return;
      if(prior!==saved.notes.length)throw new StudioError('A new result arrived. Read it before adding another.',409);
      if(prior>=200)throw new StudioError('Recheck the installation and save a new review for additional observations.',409);
      db.prepare('INSERT INTO steam_observation VALUES(?,?,?,?,?)')
        .run(randomUUID(),id,now(),JSON.stringify(data),hash);
    });
  }
  return {history,open,save,record};
}
