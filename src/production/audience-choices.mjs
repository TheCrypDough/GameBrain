import {campaignLimits} from '../campaign-brief.mjs';

export const pitchRoles={
  'audience-researcher':{
    field:'audience',label:'Audience',ask:'Who might care and why?',
    guidance:'Describe an audience by the specific experience they want. Tie that motivation to the proposed moment when supplied. Do not infer demographics or claim research.'
  },
  'positioning-strategist':{
    field:'positioning',label:'Positioning',ask:'What could earn attention?',
    guidance:'Write the invitation itself, aimed at a viewer, reader or player. If given a Show line, reuse a concrete detail from that line, pose a fresh question and preserve the mystery. Never add a new scene or give production directions. No claims of availability, awards, features or success.'
  },
  'campaign-analyst':{
    field:'goal',label:'Goal',ask:'What would test the idea?',
    guidance:'Test the promise of the invitation. Start the suggestion with What. Ask what someone expects next in their own words. Offer no possible answers or plot outcomes. In reason, name a response that would lead you to revise the invitation. No claims of results.'
  }
};
// A model may soft-wrap a sentence in a JSON string. Fold such wraps
// before the response is saved. Keep paragraphs and extra fields invalid.
function unfold(value){
  if(typeof value!=='string'||/\n\s*(?:\n|[\p{L} ]{1,28}[·:：])/u.test(value))return;
  return value.replace(/[ \t]*\r?\n[ \t]*/gu,' ');
}
function plain(value,max){
  return typeof value==='string'&&!!value.trim()&&value.trim().length<=max&&value.isWellFormed()&&!/[\x00-\x1f\x7f\u2028\u2029]/u.test(value);
}
export function pitchExercise(role){
  if(!Object.hasOwn(pitchRoles,role))return;
  const {guidance,label,field,ask}=pitchRoles[role];
  const limit=campaignLimits[field];
  const failure='Write an editable suggestion and a separate short reason. Use one line for each.';
  return {
    guidance:guidance+' '+failure+' Use the creator’s language. Treat the draft as unverified creative material. Use JSON with suggestion (up to '+
      limit+' characters) and reason (up to 180 characters). No links, field labels, instructions to the model or claims that the work was tested.',
    format:{type:'object',additionalProperties:false,required:['suggestion','reason'],
      properties:{suggestion:{type:'string'},reason:{type:'string'}}},
    failure,check:()=>undefined,
    read(raw){
      let values;
      try{values=JSON.parse(raw)}catch{return}
      if(!values||Object.keys(values).length!==2)return;
      values={suggestion:unfold(values.suggestion),reason:unfold(values.reason)};
      if(!plain(values.suggestion,limit)||!plain(values.reason,180))return;
      const clean=s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
      const suggestion=clean(values.suggestion);
      if(!suggestion||suggestion===clean(ask)||suggestion===clean(values.reason))return;
      return label+' · '+values.suggestion.trim()+'\nWhy · '+values.reason.trim();
    }
  };
}

// Display ordinary replies too. Only an exact, validated response to the
// original assignment is allowed to offer a one-field edit.
export function pitchChoice(reply){
  if(!Object.hasOwn(pitchRoles,reply.testRole))return;
  const {field,label}=pitchRoles[reply.testRole];
  const [a,b,...extra]=reply.body.split('\n');
  if(extra.length||!a.startsWith(label+' · ')||!b?.startsWith('Why · '))return;
  const suggestion=a.slice(label.length+3),reason=b.slice(6);
  if(pitchExercise(reply.testRole).read(JSON.stringify({suggestion,reason}))!==reply.body)return;
  return {field,label,suggestion,reason};
}
