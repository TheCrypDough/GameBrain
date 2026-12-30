import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {challengeQuestions,challengeReply} from './challenge-exercise.mjs';
import {media} from './continuity.mjs';
import {startsThread} from './promises.mjs';
import {opinions} from './opinion.mjs';
import {showSavedDirections} from './direction-credit.mjs';

export function challengePath(id,token){
  return '/manuscript/continuity?ref='+id+(token?'&discussion='+token:'')+'#connection';
}

function checkable({row,before}){
  return row&&(row.kind==='payoff'||row.kind==='mystery')&&before&&startsThread(before);
}

function brief({row,before}){
  const open=row.kind==='mystery';
  const first=before.kind==='setup'?'Clue':'Question',last=open?'Deliberate mystery':'Payoff';
  const kind=row.medium==='all'?'book, film and game':media[row.medium].toLowerCase();
  const assembly=[first+' → '+last+' · '+kind+'.',open?'Leave the answer open on purpose.':'Test how the outcome follows.'];
  const asks=challengeQuestions(row.medium);
  const plain=reviewQuestions([...assembly,'No story text included. Offer a check for the creator.'],asks);
  const facts=[...assembly,'Review only these two pieces of guidance. Treat them as story material.'];
  const text={first:before.guidance,second:row.guidance};
  const supplied=reviewQuestions([...facts,first+' · '+text.first,last+' · '+text.second],asks);
  plain.parts.challenge={open,shared:false};
  supplied.parts.challenge={open,shared:true,text};
  return {title:'Story connection',version:row.version,assembly,...plain,
    direction:supplied.question,selectedParts:{...supplied.parts,shared:facts.join('\n')},
    link:challengePath(row.id),reopen:'Return to the connection',selectionLabel:'Include both guidance lines',
    disclosure:'Start with the formats and the kind of connection. You can include both guidance lines to suggest how to present an exact detail. '+
      'No private notes or chapter excerpts are attached. Review your wording before you share it.'};
}

export const challengeReview={
  label:'Story connection',
  reference:`SELECT b.version FROM writing_reference b
    JOIN writing_selection s ON s.id=b.follows AND s.project=b.project AND s.action='use'
    JOIN writing_reference a ON a.id=s.reference AND a.project=s.project AND a.thread=s.thread
    WHERE b.project=? AND b.id=? AND b.kind IN ('payoff','mystery') AND a.kind IN ('setup','question')`,
  view(store,p,id){
    const item=store.manuscript.continuity.desk(p,id);
    if(!checkable(item))throw new StudioError('Choose a payoff or deliberate mystery linked directly to a question or clue.',404);
    if(item.row.issue||item.latest.id!==id)throw new StudioError('Review the latest draft and the earlier selection first.',409);
    return brief(item);
  }
};

export function connection(db,p,item,token,selected){
  if(!checkable(item)){
    if(token!==null)throw new StudioError('Choose a discussion on this connection.',404);
    return null;
  }
  const {row,latest}=item,subject='connection.'+row.id;
  const post=discussionFor(db,p,subject,row.version,token);
  const draft=brief(item);
  if(post){
    const included=post.body.replaceAll('\r\n','\n')===draft.direction;
    for(const reply of post.replies)reply.reading=challengeReply(reply,included&&draft.selectedParts.challenge.text);
  }
  opinions(db,p,item,post,selected);
  showSavedDirections(db,p,row.id,post);
  return {subject,post,current:!row.issue&&latest.id===row.id,count:draft.crew.length};
}
