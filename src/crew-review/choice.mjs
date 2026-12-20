import { matchBrief } from '../crew-vocabulary.mjs';
import { specialistTeams, studioLeadership } from '../specialist-roster.mjs';
import { roleSkill } from '../role-skills.mjs';
import { normalized } from '../crew-search.mjs';

// Predictions are private comparisons. Nothing that dispatches, approves or
// changes a mission reads them. Never pass the original assignee or answer in.
export const candidates=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])];
export const reviewLabels={focused:'Focused check',full:'Full review'};
export const trialPrompts={
  effect:'Could this do more than give planning advice?',
  external:'Could this leave the local studio?',
  cost:'Could an account, contract or credit balance be involved?',
  protected:'Could this affect private material, rights or approved work?',
  linked:'Does it rely on another step or more project material?',
  permission:'Was a mission-specific approval missing?',
  unclear:'Is the task or its best method still uncertain?'
};
const rules=1;
const local=new Set(['lm-studio','omarchy','ollama','codex-local']);
const online=new Set(['claude','antigravity','codex']);
const result=(answer,reason)=>({answer,reason});
const check=(flag,on,off,other)=>flag===true?result('yes',on):flag===false?result('no',off):result('unknown',other);
const negative=flag=>typeof flag==='boolean'?!flag:undefined;

const choose=(role,why)=>({role,method:role?roleSkill(role).pin:null,why});
let cards;
function uniqueDescription(words) {
  // Fall back only on a distinctive phrase in one installed description.
  cards??=candidates.map(({id})=>[id,normalized(roleSkill(id).when)]);
  const tokens=normalized(words).trim().split(' ').filter(Boolean);
  const phrases=[];
  for(let i=0;i<=tokens.length-4;i++){
    const part=tokens.slice(i,i+4);
    if (part.filter(t=>t.length>=5).length>=2) phrases.push(' '+part.join(' ')+' ');
  }
  const hits=cards.filter(([,text])=>phrases.some(phrase=>text.includes(phrase)));
  return hits.length===1?hits[0][0]:null;
}

function predict(words) {
  if (!words || words.length>4000) return choose(null,'The instructions are missing or too long for this check.');
  const {matches,namedLeads,reviews,omitted,split}=matchBrief(words);
  if (reviews.length||split) return choose(null,'A council or a film and play handoff needs a human decision.');
  const ids=[...matches,...namedLeads];
  if(ids.length>1)return choose(null,'More than one job fits. Split the request or pick a lead.');
  if(ids.length===1)return choose(ids[0],'The task names one recognizable role or craft.');
  if(omitted.length)return choose(null,'The request excludes roles and gives no single alternative.');
  const id=uniqueDescription(words);
  return id?choose(id,'One installed method has a distinctive phrase from the request.'):
    choose(null,'No single role or method is clear from these instructions.');
}

export function routeIdea({words,action,separate,approved,provider,plain,complete}) {
  const method=predict(words);
  const text=(words??'').normalize('NFKC').toLowerCase();
  const more=/\b(?:edit|build|install|change|alter|delete|replace|send|write|rewrite|execute|approve|remove|update|modify|copy|create|publish|apply|commit|push|release|deploy|upload|generate|render|save|run|connect|drop|launch|reset|turn on|uninstall|override|erase|move|cancel|schedule|register|revoke|rename|disable|enable|ship)\w*\b/u.test(text);
  const remote=/\b(?:upload|download|share|post|publish|release|send|submit|cloud|export|email|external|live|online|http|https|www|network|public|steam|social|webhook)\w*\b|@/u.test(text);
  const spending=/\b(?:price|paid|pay|spend|credits?|tokens?|account|billing|budget|invoice|licen[cs]e|api|subscription|contract|purchase|order|charge|renew|upgrade|payment|checkout|refund|monetiz\w*)\b|[$€£]/u.test(text);
  const sensitive=/\b(?:private|personal|access|password|credentials?|production|secret|owner|approved|permissions?|canon|locked|pinned|reference|attachment|rights|copyright|consent|signed|license|licence|identity|voice|key|keys|file|database|backup|data|user|credit)\w*\b/u.test(text);
  const simple=complete===true&&method.role&&text.length<=350&&
    /^(?:explain|compare|which|how|why|suggest|describe|what|when|where|would|does)\b/u.test(text)&&
    !/[;{}\n]|(?:\bthen\b)|(?:\band\b)|(?:[.?!]\s+\S)/u.test(text);
  const outside=online.has(provider)?true:local.has(provider)?false:undefined;
  const context=separate===false||plain===false?true:separate===true&&plain===true?false:undefined;
  const checks={
    effect:check(more?true:action?action!=='plan':undefined,'The task may involve more than simple advice.',
      'A planning request without a detected change instruction.','No action recorded.'),
    external:check(remote?true:outside,'An external service or handoff may be involved.',
      'A local text worker with no apparent sharing request.','The route is unconfirmed.'),
    cost:check(spending?true:outside,'The wording or model route may involve paid usage.',
      'No account or cost signal found.','The cost boundary is unclear.'),
    protected:check(sensitive?true:negative(plain),'Protected material or extra context may be involved.',
      'No protected material signaled in this short request.','The input boundary is unknown.'),
    linked:check(context,'This has other steps or supplied context.','A single request without extra project material.',
      'The task sequence or context is unknown.'),
    permission:check(negative(approved),'No separate approval was recorded for this mission.',
      'A specific mission approval was recorded.','Approval evidence is missing.'),
    unclear:!method.role?result('yes',method.why):simple?result('no','A short, single request suggests one method.'):
      result('unknown','The request needs more interpretation or the record is incomplete.')
  };
  const path=Object.values(checks).every(v=>v.answer==='no')?'focused':'full';
  return {rules,...method,path,checks};
}

// These authored examples never enter project history or owner totals.
const example={action:'plan',separate:true,approved:true,provider:'ollama',plain:true,complete:true};
export const practice=[
  {...example,id:'recipe',title:'A recipe the player can read',words:'Explain the crafting recipe.'},
  {...example,id:'trailer',title:'An invitation to a premiere',words:'Publish the final trailer on Steam.',action:'build',
    approved:false,provider:'unknown',plain:false},
  {...example,id:'voice',title:'A line in the rain',words:'Which dialogue choice sounds more like a warning?',
    provider:'antigravity'},
  {...example,id:'mix',title:'One cue, two departments',words:'Try both gameplay and sound effects.',separate:false}
];
