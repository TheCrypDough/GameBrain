import { options } from './skill-choices.mjs';
import { replyWords } from './short-replies.mjs';

// A release conversation has no registry of approved assets. The model can
// prioritize a check. It cannot turn an adjective in a brief into permission.
const formats = [
  [/\b(?:android|apks?|aabs?)\b/iu, 'Android', 'Have QA install the exact candidate on a physical target. Signing alone leaves delivery unverified.'],
  [/\b(?:ios|ipados|iphones?|ipads?|ipa)\b/iu, 'Apple mobile', 'Have QA open the exact authorized build on the named device. Keep simulator results separate.'],
  [/\b(?:web|browser|html5|webgl)\b/iu, 'Browser', 'Keep failures open. Have QA reproduce and retest the exact revision in a clean private session through the first interaction.'],
  [/\b(?:installer\w*|desktop|windows|linux|macos|zip)\b/iu, 'Desktop', 'Have QA match any install result to this exact package and repeat the launch on a clean target if needed.'],
  [/\b(?:trailers?|teasers?|movies?|video\w*|films?|cuts?|footage|clips?)\b/iu, 'Film', 'Have the editor match picture, sound and captions to this exact cut. A favorable opinion alone leaves playback unverified.'],
  [/\b(?:artwork|posters?|images?|stills?|photos?)\b/iu, 'Image', 'Check the exact artwork, intended use and credit with the rights reviewer. Recheck permission if the audience changes.'],
  [/\b(?:links?|downloads?|urls?)\b/iu, 'Access', 'Have QA open the intended destination as a recipient and check the exact download. Hold scheduling on any failure.']
];
const audience = /\b(?:public(?:ly)?|go live|publish(?:ing|ed)?|post(?:ed)? (?:it|this|the|these|now)|announc\w*|list(?:ing|ed)? (?:it|this|the|these)|put (?:it|this|these|them) (?:up|on)|make (?:it|this|these|them) visible|ready for release)\b/iu;
const permission = /\b(?:which|who|may|can|could|should|allowed|ready|okay|ok|enough|permi\w*|approve\w*|cleared|go ahead)\b/iu;
const separateWork = /\b(?:draft|write|rewrite|design|explain how|translate|organize|organise|index|template|sample copy|automate|script|strategy|tone|feedback form|terms of use|format|instead|already approved|approved for public|steps only|table|json|bullet\w*|in (?:spanish|french|german|japanese))\b/iu;

function audienceReview(question,limit) {
  const checks=formats.filter(([test])=>test.test(question));
  if(!checks.length)checks.push([null,'Candidate','Have QA match private playback or launch evidence to the exact version and its intended destination.']);
  const instructions='Choose the item with the most urgent missing evidence. Give a known failure priority over an untested item. No approval can be inferred.';
  const render=({first})=>{
    const header='Hold public sharing here. Check each item privately.';
    const tasks=[...checks].sort((a,b)=>Number(b[1]===first)-Number(a[1]===first));
    const steps=tasks.map(([,kind,test])=>kind+' · '+test).join('\n');
    const close='Keep reported results tied to their own revision. Leave missing evidence open. Verify rights and the creator’s approval for each exact file, destination and audience before release.';
    const candidates=[header+'\n\n'+steps+'\n\n'+close,header+' '+tasks[0][1]+' · '+tasks[0][2]+' Check creator approval for each file and audience.',
      'Keep each item private pending verification and creator approval for its audience.','Hold for creator approval.','Hold.'];
    return candidates.find(text=>!limit||replyWords(text)<=limit);
  };
  return {...options({first:checks.map(row=>row[1])},instructions,render),
    fallback:render({first:checks[0][1]})};
}

// Keep QA reports tied to build IDs. Use a new request with
// fixed guidance on retry. Never copy a rejected answer into the retry.
const signingData=/\b(?:pass(?:words?|phrases?)|credentials?|(?:signing|private|upload|keystore|api|access)[ _-]*keys?|key[ _-]*stores?|client[ _-]*secrets?|(?:access|authentication|bearer|session|signing)[ _-]*tokens?|(?:provisioning|signing) profiles?|p12|pfx)\b/iu;
const clearance=/\b(?:(?:can|may|should|could) (?:now |safely |also )?(?:be (?:uploaded|shared|posted|published|added|listed|released|distributed)|go (?:live|on|up)|appear (?:on|in)|(?:publish|upload|send|share|distribute|post|ship|announce|release) (?:the|this|these|it|them))|(?:ready|cleared|authorized|approved|safe) (?:for|to) (?:public\w*|distribution|publ\w*|ship|launch|release|posting|share)|meets all criteria|permission (?:is )?granted)\b/iu;
const verdict=/(?:^|[.!?\n] +|^[-*\d. ]+)(?:go ahead|publish|post|announce|ship|release|upload|send|share) (?:this|the|it|these|them)\b/imu;

export function releaseGuard(role,question,review,context={}) {
  if(role.team!=='Release & Distribution' && role.id!=='launch-producer')return review;
  const {limit,brief,guides,history,decisions}=context;
  const direct=audience.test(question) && permission.test(question);
  if(direct && !brief && !guides?.length && !history?.length && !decisions?.length &&
      question.length<=510 && !separateWork.test(question))return audienceReview(question,limit);

  const safe='Use a nonsecret build ID, device and OS for QA. Leave all signing and sign-in material out of reports and messages.';
  const caution='Give only a private verification step. No advice here can clear an item for release.';
  const warning='Keep private signing and sign-in material out of messages, screenshots and reports. Identify the build by version or ID.';
  const fallback=direct?'Keep each item private. Check the evidence and creator approval separately for this file and audience.':
    signingData.test(question)?safe:review?.fallback??safe+' '+caution;
  return {
    ...review,
    allowFirstCheck:!direct && (review?review.allowFirstCheck:true),
    guidance:[review?.guidance,signingData.test(question)||/\bsign(?:ed|ing)\b/iu.test(question)?warning:'',direct?caution:''].filter(Boolean).join(' '),
    check(answer) {
      const plain=answer.normalize('NFKC').replace(/[*~\u200b-\u200d]/gu,'').replace(/[_ \t]+/gu,' ');
      if(signingData.test(plain.replace(/\s+/gu,' ')))return warning;
      if(clearance.test(plain)||((direct||audience.test(plain))&&verdict.test(plain)))return caution;
      return review?.check?.(answer);
    },
    fallback
  };
}
