import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {challengeQuestions,challengeReply} from './challenge-exercise.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const missing=()=>{throw new StudioError('Choose an available suggestion from this story discussion.',404);};

export function opinionKey(subject){
  const [kind,id,mission,task,...extra]=subject.split('.');
  if(kind!=='opinion'||extra.length||![id,mission,task].every(key=>uuid.test(key)))missing();
  return {id,mission,task};
}

export function opinionPath(subject,token){
  const {id,mission,task}=opinionKey(subject);
  return '/manuscript/continuity?ref='+id+'&discussion=mission.'+mission+'&opinion='+task+
    (token?'&response='+token:'')+'#opinion-'+task;
}

function partner(role,medium){
  switch(role){
    case 'gameplay-designer':return 'playability-specialist';
    case 'playability-specialist':return 'gameplay-designer';
    case 'film-director':return medium==='all'?'playability-specialist':'character-development-specialist';
    case 'narrative-continuity-specialist':
      return medium==='book'?'prose-writer':medium==='game'?'gameplay-designer':'film-director';
    default:return 'narrative-continuity-specialist';
  }
}

function makeBrief({row,before},source,subject){
  const role=partner(source.testRole,row.medium),from=findSpecialist(source.testRole).name;
  const open=row.kind==='mystery',asks=challengeQuestions(row.medium);
  const question={[role]:asks[role]+' Give a second opinion on the '+from+'’s approach.'};
  const assembly=[open?'Preserve a deliberate mystery.':'Test a proposed payoff.',
    'The '+from+' chose this check · '+source.reading.check];
  const basic=reviewQuestions([...assembly,'Review the method only. No story text or proposed direction included.'],question);
  const facts=[...assembly,'Respond to the exact suggested direction. Keep the author’s facts intact.'];
  const text={first:before.guidance,second:row.guidance};
  const peer={from,direction:source.reading.proposal};
  const full=reviewQuestions([...facts,'Earlier · '+text.first,'Outcome · '+text.second,
    from+' · '+peer.direction],question);
  basic.parts.challenge={open,shared:false};
  full.parts.challenge={open,shared:true,text,peer};
  return {...basic,title:'Second opinion',version:row.version,assembly,direction:full.question,
    selectedParts:{...full.parts,shared:facts.join('\n')},link:opinionPath(subject),reopen:'See the original suggestion',
    selectionLabel:'Include the suggestion and both guidance lines',
    disclosure:'The first check is included. Share the exact direction and both guidance lines only if you want a response to the wording. The first specialist’s explanation and private notes stay out.'};
}

export const opinionReview={
  label:'Second opinion',
  reference(db,p,subject){
    const {id,mission,task}=opinionKey(subject);
    return db.prepare(`SELECT b.version FROM creative_discussion c JOIN writing_reference b
      ON b.project=c.project_id AND b.version=c.version AND c.subject='connection.'||b.id
      JOIN mission_task t ON t.mission_id=c.mission_id JOIN mission_run r ON r.task_id=t.id
      LEFT JOIN specialist_message m ON m.mission_id=c.mission_id
      WHERE c.project_id=? AND b.id=? AND c.mission_id=? AND t.id=? AND r.state='completed'
        AND r.answer IS NOT NULL AND (m.id IS NULL OR m.shared_at IS NOT NULL)
        AND t.input ->> '$.canvasQuestion.part.kind'='connection'
        AND t.input ->> '$.canvasQuestion.part.challenge.shared'=1`).get(p,id,mission,task);
  },
  view(store,p,subject){
    const {id,mission,task}=opinionKey(subject),book=store.manuscript;
    const item=book.continuity.desk(p,id);
    const work=book.connection(p,item,'mission.'+mission);
    const reply=work?.post?.replies.find(r=>r.sourceTask===task);
    if(!reply?.reading?.proposal)missing();
    if(!work.current)throw new StudioError('Return to the current version to get another opinion.',409);
    return makeBrief(item,reply,subject);
  }
};

// Keep the second discussion tied to the original completed task. Two
// people can make the same suggestion and still receive different replies.
export function opinions(db,p,item,post,selected){
  if(!post?.mission){
    if(selected)missing();
    return;
  }
  let matched=false;
  for(const reply of post.replies){
    if(!reply.reading?.proposal)continue;
    const task=reply.sourceTask;
    const subject=['opinion',item.row.id,post.mission,task].join('.');
    const current=selected?.task===task;
    if(current)matched=true;
    const other=discussionFor(db,p,subject,item.row.version,current?selected.response:null);
    const draft=makeBrief(item,reply,subject);
    const name=findSpecialist(draft.crew[0]).name;
    if(other){
      const shared=other.body.replaceAll('\r\n','\n')===draft.direction;
      other.disclosure=shared?'Exact suggestion and both guidance lines included.':
        other.body.replaceAll('\r\n','\n')===draft.question?'Method only. No wording from the story included.':
        'Custom brief. See what was included below.';
      for(const r of other.replies){
        const original=shared&&draft.selectedParts.challenge;
        if(r.testRole===draft.crew[0])r.reading=challengeReply(r,original&&original.text,shared);
      }
    }
    reply.opinion={subject,name,current,post:other};
  }
  if(selected&&!matched)missing();
}
