import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function requireChoice(ok,status=400){
  if(!ok)throw new StudioError('Choose a setting on this exact pair of saved versions.',status);
}

export function choiceKey(subject){
  requireChoice(typeof subject==='string'&&subject.length<200);
  const [type,plan,piece,from,to,key,...extra]=subject.split('.');
  requireChoice(type==='variant'&&[plan,piece,from,to].every(k=>uuid.test(k))&&from!==to&&!extra.length&&
    !!key&&/^[a-zA-Z][a-zA-Z0-9]{0,24}(?:-[0-9]{1,2})?$/u.test(key));
  return {plan,piece,from,to,key};
}

export function choicePath(subject,token){
  const {plan,piece,from,to,key}=choiceKey(subject);
  const query=new URLSearchParams({compare:from,with:to,decision:key});
  if(token)query.set('reply',token);
  return '/production/'+plan+'/'+piece+'?'+query+'#compare-crew';
}

export function choiceMeeting(db,p,selected,pair,decision,reply){
  const {alternatives,comparison:[a,b]}=pair;
  if(!alternatives.length){
    requireChoice(decision===null&&reply===null,404);
    return null;
  }
  const prefix=['variant',selected.plan_id,selected.id,a.id,b.id,''].join('.');
  const notes=db.prepare(`SELECT subject,max(rowid) AS recent FROM creative_discussion
    WHERE project_id=? AND version=? AND substr(subject,1,length(?))=?
    GROUP BY subject ORDER BY recent DESC`).all(p,selected.version,prefix,prefix);
  const posted=notes.map(n=>alternatives.find(o=>prefix+o.id===n.subject)).filter(Boolean);
  const option=decision===null?posted[0]:alternatives.find(o=>o.id===decision);
  requireChoice(decision===null||option,404);
  requireChoice(reply===null||decision!==null&&!!reply);
  const subject=option&&prefix+option.id;
  const post=subject?discussionFor(db,p,subject,selected.version,reply):null;
  return {prefix,option,posted,subject,post};
}
