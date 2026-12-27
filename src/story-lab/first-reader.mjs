import {randomUUID} from 'node:crypto';
import {choice,required,StudioError} from '../studio-fields.mjs';
import {webBuildFingerprint} from '../web-build.mjs';
import {discussionFor} from './scene-discussion.mjs';

export const firstReaderSchema=`
  CREATE TABLE IF NOT EXISTS reading_response (
    id TEXT PRIMARY KEY,
    revision_id TEXT NOT NULL REFERENCES revision_web_build(revision_id),
    manifest TEXT NOT NULL,
    edition TEXT NOT NULL,
    moment TEXT NOT NULL CHECK(moment IN ('passage','film','handoff','choice')),
    reaction TEXT NOT NULL CHECK(reaction IN ('clear','surprise','lost')),
    observation TEXT NOT NULL,
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS reading_by_revision ON reading_response(revision_id,submitted_at);
  PRAGMA user_version = 167;
`;

export const moments={passage:'Reading the passage',film:'Watching the scene',handoff:'Taking control',choice:'Seeing my choice play out'};
export const reactions={clear:'It made sense',surprise:'It surprised me',lost:'I lost the thread'};
export const tips={
  passage:'Read the last line aloud. What do you expect to see in the first shot?',
  film:'Watch once without reading. Which detail tells you what the character wants?',
  handoff:'Skip the opening and pause at the first decision. What clues survive the cut?',
  choice:'Try both choices. What changed because of the one you picked?'
};
export const editionSubject=id=>'reading:'+id;

export const readingSubject=(revision,response)=>'reading.'+revision+'.'+response;
// Studio also uses reading.<id> for a character audition. Preserve that
// saved key. A First reader response always identifies both edition and note.
export function isReaderResponse(subject){
  if(typeof subject!=='string'||!subject.startsWith('reading.'))return false;
  const [,revision,response,...extra]=subject.split('.');
  const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
  return !extra.length&&uuid.test(revision)&&uuid.test(response);
}
export function readingLink(subject){
  if(!isReaderResponse(subject))throw new StudioError('Choose a response from this reading.');
  const [,revision,response]=subject.split('.');
  return {revision,response};
}
export function readingPath(link,discussion){
  const query=new URLSearchParams({response:link.response});
  if(discussion)query.set('discussion',discussion);
  return '/revisions/'+link.revision+'/first-reader?'+query+(discussion?'#reader-notes':'#responses');
}

// No playback trail. A reader chooses the moment and describes it in
// their own words. The response always belongs to the original edition.
export function createFirstReaders(db,write,paths,webBuild,npcCards,lab){
  const from=`FROM reading_response n JOIN revision v ON v.id=n.revision_id
    WHERE v.project_id=? AND n.revision_id=?`;
  function open(p,id){
    const row=db.prepare('SELECT label FROM revision WHERE id=? AND project_id=?').get(id,p);
    const build=row&&webBuild(id);
    if(build?.storyPaths?.format!=='reading-v1'||build.provenance?.source!=='story-paths')
      throw new StudioError('Open a saved Read, watch and play version.',404);
    const selection=paths.readingSelection(p,build.storyPaths);
    const manifest=webBuildFingerprint(build),edition=build.storyPaths.key;
    function check(){
      const current=webBuild(id);
      if(current?.storyPaths?.format!=='reading-v1'||current.storyPaths.key!==edition||webBuildFingerprint(current)!==manifest||npcCards.revision(id)||
        paths.withPassage(p,selection.id,selection.fields,edition).prior!==id)
        throw new StudioError('Review the current passage and scenes before inviting a reader.',409);
    }
    return {projectId:p,revisionId:id,label:row.label,build,manifest,edition,selection,check};
  }
  return {
    open,
    save(p,id,original,input){
      return write(()=>{
        if(original.projectId!==p||original.revisionId!==id)throw new StudioError('Reopen this reading.',409);
        original.check();
        const moment=choice(input.moment,moments,'moment');
        const reaction=choice(input.reaction,reactions,'response');
        const note=required(input.observation,'Your note',320).replace(/\s+/gu,' ');
        db.prepare(`INSERT INTO reading_response (id,revision_id,manifest,edition,moment,reaction,observation,submitted_at)
          VALUES (?,?,?,?,?,?,?,?)`).run(randomUUID(),id,original.manifest,original.edition,moment,reaction,note,new Date().toISOString());
      });
    },
    review(p,link){
      const original=open(p,link.revision);
      original.check();
      const note=this.read(p,link.revision,link.response);
      if(note.edition!==original.edition||note.manifest!==original.manifest)
        throw new StudioError('Reopen the original reading before discussing it.',409);
      return {note,take:lab.open(p,original.selection.id)};
    },
    discussion(p,original,selected,post){
      const take=lab.open(p,original.selection.id);
      const key=readingSubject(original.revisionId,selected.id);
      return {take,discussion:discussionFor(db,p,key,take.version,post)};
    },
    list(p,id){
      return db.prepare('SELECT n.* '+from+' ORDER BY n.submitted_at DESC,n.rowid DESC LIMIT 30').all(p,id);
    },
    read(p,id,response){
      const note=db.prepare('SELECT n.* '+from+' AND n.id=?').get(p,id,response);
      if(!note)throw new StudioError('Choose a reader response on this version.',404);
      return note;
    }
  };
}
