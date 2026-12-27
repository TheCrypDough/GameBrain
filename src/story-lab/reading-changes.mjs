import {choice,required,StudioError} from '../studio-fields.mjs';
import {sceneFields} from './scene.mjs';
import {readingPath} from './first-reader.mjs';

// Keep the creative decision on the new take and its origin here. Neither
// the guest's words nor a copy of an agent reply belongs in a new scene.
export const readingChangeSchema=`
  CREATE TABLE IF NOT EXISTS reading_change (
    take TEXT PRIMARY KEY REFERENCES beat_take(id),
    response TEXT NOT NULL UNIQUE REFERENCES reading_response(id),
    field TEXT NOT NULL,
    mission TEXT REFERENCES mission(id),
    specialist TEXT,
    CHECK((mission IS NULL)=(specialist IS NULL))
  ) STRICT;
  PRAGMA user_version = 168;
`;

export const readingLines={
  passage:{opening:['Opening','first']},
  film:{line:['Spoken line','reveal'],clue:['Clue','reveal']},
  handoff:{reminder:['After Skip','skip'],clue:['Clue','control']},
  choice:{leftReply:['A · Reaction','a'],rightReply:['B · Reaction','b'],
    leftLater:['A · Later','laterA'],rightLater:['B · Later','laterB']}
};

export function createReadingChanges(db,lab,readers,paths){
  const select=`SELECT c.take,t.version,c.response,r.revision_id AS revision,r.manifest,r.edition,c.field,c.mission,c.specialist
    FROM reading_change c JOIN reading_response r ON r.id=c.response
    JOIN beat_take t ON t.id=c.take JOIN revision v ON v.id=r.revision_id
    WHERE t.project_id=v.project_id AND t.project_id=?`;
  const byTake=db.prepare(select+' AND c.take=?');
  const byResponse=db.prepare(select+' AND c.response=?');
  const record=db.prepare('INSERT INTO reading_change (take,response,field,mission,specialist) VALUES (?,?,?,?,?)');
  function origin(p,take){
    const item=byTake.get(p,take);
    if(!item)return null;
    return {link:readingPath(item,item.mission?'mission.'+item.mission:null),specialist:item.specialist};
  }
  // The new take supersedes the opening in the earlier edition. Recover
  // only its two outgoing choices. Never revive the old reader invitation.
  function carry(p,take){
    if(!take.parent||!take.passage||!lab.currentApproval(take,take.reviews[0]?.id))return null;
    const item=byTake.get(p,take.id);
    if(!item)return null;
    const stale={stale:true};
    try{
      const original=readers.open(p,item.revision);
      const {id,fields}=original.selection;
      if(id!==take.parent||original.edition!==item.edition||original.manifest!==item.manifest)return stale;
      const parent=lab.open(p,id);
      if(!parent.passage||['decision','revision','start','end'].some(key=>parent.passage[key]!==take.passage[key]))return stale;
      const {left,right}=fields;
      // Resolve the new opening and the exact approvals on A and B. A new
      // review of even the same take requires a manual choice.
      const draft=paths.plan(p,take.id,{review:take.reviews[0].id,left,right});
      const title=side=>draft.data.scenes[draft.data.next[side]]?.title;
      return {original:item.revision,saved:draft.reading.prior,left,right,
        next:{left:title('left'),right:title('right')}};
    }catch(error){
      if(error instanceof StudioError&&[404,409].includes(error.status))return stale;
      throw error;
    }
  }
  function result(p,link){
    const item=byResponse.get(p,link.response);
    return item?.revision===link.revision?{id:item.take,version:item.version}:null;
  }
  function propose(p,original,link,{id,field,line,post,role}){
    const note=readers.read(p,link.revision,link.response);
    if(original.projectId!==p||original.revisionId!==link.revision||note.manifest!==original.manifest||note.edition!==original.edition)
      throw new StudioError('Reopen this response to try a change.',409);
    const {take,discussion}=readers.discussion(p,original,note,post||null);
    const cue=choice(field,readingLines[note.moment],'line for this moment');
    const [label,max]=sceneFields[cue];
    const words=required(typeof line==='string'?line.replace(/\r\n?/gu,'\n'):line,label,max);
    if(words===take.scene[cue])throw new StudioError('Try different words before saving.');
    const reply=post&&role&&discussion?.replies.find(row=>row.testRole===role);
    if((post||role)&&(!reply||!discussion.mission))throw new StudioError('Return to the original specialist check.',409);
    const mission=reply?discussion.mission:null,specialist=reply?reply.author:null;
    const fact=take.source?{id:take.source.id,version:take.source.version}:null;
    // The active approval and edition are checked inside the same write as
    // the new take. A repeat after a lost response can return only that take.
    const saved=lab.save(p,{id,parent:take.id,fact,scene:{...take.scene,[cue]:words}},undefined,
      ()=>original.check(),()=>record.run(id,note.id,cue,mission,specialist));
    const stored=byTake.get(p,saved.id);
    if(!stored||stored.response!==note.id||stored.field!==cue||stored.mission!==mission||stored.specialist!==specialist)
      throw new StudioError('Use the proposal linked to this response.',409);
    return {id:saved.id,version:saved.version};
  }
  return {origin,result,propose,carry};
}
