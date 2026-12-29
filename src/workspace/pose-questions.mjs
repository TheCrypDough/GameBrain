// These are questions about wording. Never change a reply, a lock, a
// contract, or a draft in response to an English word match.
const contact=/\b(?:(left|right)\s+)?(hand|foot|knee|elbow|paw|wing|palm|shoulder|wrist|heel|hoof)\b(?:\s+[\p{L}-]+){0,3}?\s+(?:on|against|at|to|along)\s+(?:(?:the|a|an|their|its)\s+)?([\p{L}-]+)\b/giu;
const toward=/\b(?:fac(?:e[ds]?|ing)|turn(?:ed|ing|s)?\s+towards?|look(?:ing|s)?\s+towards?)\s+(?:towards?\s+)?(?:the\s+)?([\p{L}-]+)\b/giu;
const returns=/\b(?:back to|revert to|return to|resume|reset|restore|restart|as they were|as it was|before (?:the|this) action|original pose|start(?:ing)? (?:position|pose))\b/iu;
const earlier=/\b(?:before|original|initial|previous|first|prior|starting)\b/iu;
const find=(re,text)=>[...text.toLowerCase().matchAll(re)];

// Questions refer only to material this contributor received as fixed.
// The recipient's actual words stay next to the creator's exact source.
function compare(key,value,source){
  const ours=find(contact,source);
  for(const [,side,part,surface] of find(contact,value)){
    const same=ours.filter(row=>row[3]===surface);
    if(same.length&&!same.some(([,held,limb])=>limb===part&&(!side||!held||side===held)))
      return 'Check the point of contact. Do the body part and side match your direction?';
  }
  const faces=find(toward,source).map(r=>r[1]);
  if(faces.length&&find(toward,value).some(r=>!faces.includes(r[1])))
    return 'Check the facing. Does this change the final direction?';
  if((key==='resume'||key==='marker')&&returns.test(value)&&earlier.test(value))
    return 'Check the return. Does a skip or interruption put the character back in an earlier pose?';
}

export function poseQuestions(task){
  const c=task.contribution;
  const sources=task.sources?.filter(s=>s.fixed&&s.marked);
  if(!c||!sources?.length||!['motion-capture-specialist','movement-director','facial-animator',
    'creature-animator','gameplay-animator','rigging-specialist','foley-artist'].includes(task.role))return [];
  const questions=[];
  for(const [key,value] of Object.entries(c.fields)){
    if(c.held?.includes(key)||typeof value!=='string')continue;
    for(const source of sources){
      const note=compare(key,value,source.value);
      if(note){
        questions.push({key,note,source});
        break;
      }
    }
  }
  return questions;
}
