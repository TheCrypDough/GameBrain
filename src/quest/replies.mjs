import {expressions} from '../figure/stage-acting.mjs';

// Use the role and the committed turn. Characters can share a name with
// a landmark. A translated line is never an identity or a branching rule.
export const replies={
  offer:['keeper','Making the offer','offer','doubt'],
  accepted:['keeper','Player accepts','acceptLine','smile'],
  refused:['keeper','Player declines','refusal','hurt'],
  relic:['keeper','Before the decision','routeLine','resolve'],
  first:['keeper','First return','aLine','relief'],
  second:['keeper','Second return','bLine','doubt'],
  invite:['ally','Asking for a gift','inviteLine','suspicion'],
  welcome:['ally','No gift needed','welcomeLine','smile'],
  joined:['ally','Joining the party','joinedLine','grin']
};
export const moods={...expressions,still:'Hold still'};
export const spoken=['acceptLine','routeLine','inviteLine','welcomeLine','joinedLine'];
export const faceKey=cue=>cue+'Face';
export const faces=Object.keys(replies).map(faceKey);
export const replyFields=[...spoken,...faces];
export const replyLimit=160;

export function cueAt(d,m){
  if(m.finished)return '';
  if(m.here===0){
    if(m.end)return m.end;
    if(m.route)return 'relic';
    return m.pledge==='open'?'offer':m.pledge;
  }
  if(m.here===3){
    if(m.friend)return 'joined';
    return d.favor===1&&m.hero==='envoy'?'welcome':'invite';
  }
  return '';
}
// A price spoken for one class would quote the wrong amount for the other.
// With a one-unit gift the envoy hears the separate welcome instead.
export const singleLine=(d,cue)=>cue!=='invite'||d.favor===1||!!d.inviteLine?.trim();
export const priceHint='Write a shared invitation without a price before assigning a voice. Each class sees its cost on Recruit.';

export function response(d,cue,hero='maker'){
  const [role,,key,defaultFace]=replies[cue];
  const face=d[faceKey(cue)]??defaultFace;
  let words=d[key];
  if(!words)switch(cue){
    case 'accepted':words='Open '+d.vault+' with '+d.tool+' or ask '+d.ally+' to help.';break;
    case 'relic':words='Take '+d.item+' to '+d.tower+'. The decision is yours.';break;
    case 'invite':words='Bring me '+(d.favor-Number(hero==='envoy'))+' '+d.supply+'. I’ll show you the way.';break;
    case 'welcome':words='I know your people. Come with me.';break;
    case 'joined':words='I’ll walk with you. You keep the promise.';break;
  }
  return {role,key,face,words};
}
