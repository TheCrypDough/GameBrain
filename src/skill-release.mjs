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
  [/\b(?:artwork|posters?|images?|stills|photos?|(?:a|an|the|our|my|one|this|that) (?:(?:approved|promo|festival|key|new|press) )?still(?=$|[\s]*[.,?!]| (?:from|with|of|on|for|and|or|but|is|was|has|image)\b))\b/iu, 'Image', 'Check the exact artwork, intended use and credit with the rights reviewer. Recheck permission if the audience changes.'],
  [/\b(?:links?|downloads?|urls?)\b/iu, 'Access', 'Have QA open the intended destination as a recipient and check the exact download. Hold scheduling on any failure.']
];
const audience = /\b(?:public(?:ly)?|go live|publish(?:ing|ed)?|post(?:ed)? (?:it|this|the|these|now)|announc\w*|list(?:ing|ed)? (?:it|this|the|these)|put (?:it|this|these|them) (?:up|on)|make (?:it|this|these|them) visible|ready for release)\b/iu;
const permission = /\b(?:which|who|may|can|could|should|allowed|ready|okay|ok|enough|permi\w*|approve\w*|cleared|go ahead)\b/iu;
const clearanceRequest = /\b(?:go (?:on|up|out|live|public)|be (?:on|posted|added|seen|listed|made public)|publish(?:ed)?|put|upload(?:ed)?|post(?:ed)?|display(?:ed)?|announc(?:e|ed)|release(?:d)?|distribut(?:e|ed)|list(?:ed)?|clear(?:ed)?|approve|ready|enough|allowed|permission|authorization|safe to|show|share|send|launch)\b/iu;
const separateWork = /\b(?:draft|write|rewrite|design|explain how|translate|organize|organise|index|template|sample copy|automate|script|strategy|tone|feedback form|terms of use|format|instead|already approved|approved for public|steps only|table|json|bullet\w*|in (?:spanish|french|german|japanese))\b/iu;

const playItem=/\b(?:demos?|playable (?:previews?|samples?|games?|builds?|prototypes?|versions?|cuts?|experiences?)|(?:the|our|an?|this|that) playable|(?:game|test|console|hand[- ]?held|steam deck) builds?|game clients?)\b/iu;
const promotion=/\b(?:trailers?|teasers?|promo(?:tional)? (?:clips?|images?)|clips?|posters?|stills|screenshots?|artwork)\b/iu;
// A publication date can be background to a private scheduling problem.
// Strip only statements of timing. A separate request to post still counts.
function withoutSchedule(question) {
  const request=question.replace(/\b(?:no |without (?:a |any )?|not (?:set|given) a |have yet to set a )public (?:(?:release|launch|opening|premiere|debut) )?(?:dates?|deadlines?|schedule|timeline)\b/giu,'date')
    .replace(/\b(?:no (?:announcement|launch) (?:has been |is )?(?:scheduled|planned|made)|(?:haven['’]t|have not|never) announced (?:anything|a date|it|this|a launch))\b/giu,'');
  // Keep an actual submission request even when its audience was described
  // only through the missing date.
  return /\b(?:publish|post|announc\w*|ship|upload|list|release|distribut\w*|share|send|go (?:live|out|up))\b/iu.test(request)?question:request;
}

const partsOfBrief=question=>question.split(/[.!?,;\n]|\b(?:while|and|but|whereas)\b/iu);

// A priority is a request for a check, never a declaration of failure.
// Override ordering only for a single unambiguous report about one item.
// Keep conditional, resolved and shared problems with the specialist.
function reportedPriority(question,checks) {
  if(/\b(?:both|either|neither)\b/iu.test(question))return;
  const unresolved=new Set();
  for(const part of partsOfBrief(question)) {
    if(/\b(?:if|unless|suppose|might|may|would|could|never|no longer|not|without issues?|fixed|resolved|repaired|stopped|(?:has|does|did|is|was|had|have)n['’]t)\b/iu.test(part))continue;
    if(!/\b(?:crashes|crashing|freezes|freezing|frozen|hangs|hanging|unresponsive|stuck|broken|fails|failing|stops (?:responding|working|playing|at)|(?:missing|needs?|no|without) (?:captions?|subtitles?)|(?:won['’]t|cannot) (?:start|open|play|load|launch))\b/iu.test(part))continue;
    const playable=playItem.test(part),promo=promotion.test(part);
    if(playable===promo)continue;
    const choices=checks.filter(([,kind])=>kind!=='Access' && kind!=='Candidate' && ['Film','Image'].includes(kind)===promo);
    const local=choices.length===1?choices:choices.filter(([test])=>test?.test(part));
    if(local.length!==1)return;
    unresolved.add(local[0][1]);
  }
  if(unresolved.size===1)return [...unresolved][0];
}

// A simple scheduling question needs two distinct work products. The model
// orders the available tests. It cannot create an approval or change a
// reported outcome. Keep ambiguous briefs on the ordinary conversation path.
function privateReview(role,question) {
  if(!['launch-producer','release-distribution-lead'].includes(role.id) ||
     !promotion.test(question) || !playItem.test(question) ||
     !/\b(?:next|first|your role|how (?:should|do|would)|what (?:should|do|would)|prioriti[sz]\w*)\b/iu.test(question) ||
     /\b(?:fix (?:the|this)|repair|crash log|debug|code|translate|explain|summari[sz]e|whose|what size|why|two (?:ideas|options)|ask me|only|instead)\b/iu.test(question) ||
     question.split('?').length>2)return;
  const checks=itemsToReview(question);
  const media=checks.filter(([,kind])=>kind==='Film'||kind==='Image');
  const builds=checks.filter(([,kind])=>!['Access','Image','Film','Candidate'].includes(kind));
  if(checks.length!==2 || media.length!==1 || builds.length!==1)return;
  const [,kind]=media[0], [,platform]=builds[0];
  const focus=partsOfBrief(question);
  const buildContext=focus.filter(s=>playItem.test(s)).join(' ');
  if(platform!=='Playable' && !itemsToReview(buildContext).some(([,name])=>name===platform))return;
  const target=platform==='Handheld'&&/\bsteam deck\b/iu.test(buildContext)?'on the Steam Deck':({
    Browser:'in the target browser',Android:'on the Android device','Apple mobile':'on the Apple device',
    Console:'on the console',Handheld:'on the handheld',Desktop:'on the desktop',Playable:'on the target device'
  })[platform];
  if(!target)return;
  const art=kind==='Image';
  const asset=art?'artwork':/\bteaser\b/iu.test(question)?'teaser':/\btrailer\b/iu.test(question)?'trailer':'clip';
  const game=/\bdemo\b/iu.test(question)?'demo':'playable build';
  const mobile=focus.some(part=>promotion.test(part)&&/\bphones?\b/iu.test(part))?' on the phone':'';
  const campaign=role.id==='launch-producer';
  const direction=campaign?'Own the campaign.':'Own delivery.';
  const guidance=direction+' Prioritize the item with an outstanding fault. A reported fix calls for a regression test. If both items need review, put the weakest evidence first. A finished asset does not prove approval.';
  const priority=reportedPriority(question,checks);
  const playback=art?'Ask the rights reviewer to match the exact artwork to its permitted use and credit.':
    'Have the editor play the exact '+asset+mobile+' and check picture, sound and '+(/\bsubtitles?\b/iu.test(question)?'subtitles':'captions')+' against the master.';
  const build='Have QA retest the exact '+game+' '+target+'. Repeat the reported action and record the revision and result, including any fix.';
  const render=({first})=>{
    const mediaFirst=(priority??first)===kind;
    if(campaign){
      // Preserve the specialist's suggested check alongside the reported blocker.
      const also=priority===first?'':' In parallel, '+(mediaFirst?build:playback).replace(/^./u,c=>c.toLowerCase());
      return 'Keep the campaign private and unscheduled. '+(mediaFirst?playback:build)+also+
        '\n\nPrepare an undated fallback without the unverified claim. Use only cleared material. If the check fails, send the fault back for correction and retest. Bring the result to the creator before making any promise.';
    }
    const delivery=asset[0].toUpperCase()+asset.slice(1)+' · '+playback;
    const playable=game[0].toUpperCase()+game.slice(1)+' · '+build;
    return (mediaFirst?[delivery,playable]:[playable,delivery]).join('\n')+
      '\n\nKeep both private. Distinguish reported results from missing checks. Verify the creator’s approval of each exact file for its destination and audience separately.';
  };
  return {...options({first:checks.map(([,name])=>name)},guidance,render),
    fallback:render({first:priority??platform})};
}
const portableTargets=[
  [/\b(?:hand[- ]?helds?|steam decks?)\b/iu, 'Handheld', 'Have QA retest the exact game build on the affected handheld. Record the steps and results for any reported failure.'],
  [/\b(?:(?:home )?consoles?|playstations?|xbox|nintendo switch)\b/iu, 'Console', 'Have QA test the exact build and controls on the target console. Keep any reported failure open until reproduced and retested.'],
];

function itemsToReview(question) {
  const items=question.replace(/\b(stills?|images?|photos?) from (?:an? |the |our |my |this )?(?:trailer|film|movie|video|cut)\b/giu,'$1');
  const checks=formats.filter(([test])=>test.test(items));
  if(playItem.test(items)) {
    const targets=items.replace(/\bportable consoles?\b/giu,'handheld');
    checks.push(...portableTargets.filter(([test])=>test.test(targets)));
    if(!checks.some(([,kind])=>['Android','Apple mobile','Browser','Desktop','Handheld','Console'].includes(kind)))
      checks.push([null,'Playable','Have QA repeat the reported behavior with the exact build on the intended device. Keep each open failure separate from untested items.']);
  }
  if(!checks.length)checks.push([null,'Candidate','Have QA match private playback or launch evidence to the exact version and its intended destination.']);
  return checks;
}

function audienceReview(role,question,limit) {
  const checks=itemsToReview(question);
  const priority=reportedPriority(question,checks);
  const instructions='Choose the item with the most urgent missing evidence. Give a known failure priority over an untested item. No approval can be inferred.';
  const render=({first})=>{
    const header=role.id==='launch-producer'?
      'Hold public sharing here. Keep the campaign unscheduled. Prepare an undated fallback for the creator while QA checks any blocker.':
      'Hold public sharing here. Check each item privately.';
    const rank=kind=>kind===priority?2:kind===first?1:0;
    const tasks=[...checks].sort((a,b)=>rank(b[1])-rank(a[1]));
    const steps=tasks.map(([,kind,test])=>kind+' · '+test).join('\n');
    const close='Keep reported results tied to their own revision. Leave missing evidence open. Verify rights and the creator’s approval for each exact file, destination and audience before release.';
    const candidates=[header+'\n\n'+steps+'\n\n'+close,header+' '+tasks[0][1]+' · '+tasks[0][2]+' Check creator approval for each file and audience.',
      'Keep each item private pending verification and creator approval for its audience.','Hold for creator approval.','Hold.'];
    return candidates.find(text=>!limit||replyWords(text)<=limit);
  };
  return {...options({first:checks.map(row=>row[1])},instructions,render),
    fallback:render({first:checks[0][1]})};
}

// An event can be a deadline for private QA. A ready poster in an earlier
// sentence does not turn an install question into a request to publish.
function asksForClearance(question) {
  if (!audience.test(question) || !permission.test(question) || !clearanceRequest.test(question))return false;
  const timing=/\b(?:before|ahead of|prior to) (?:(?:any|a|an|the|our) )?(?:(?:planned|public) )?(?:announcements?|launch|release|publishing|posting|announcing)\b/giu;
  const request=question.replace(timing,'');
  if (request===question || audience.test(request) || question.split('?').length>2)return true;
  const check=/\b(?:how|what|which) (?:should|can|could|do) (?:we|i|qa|testers|the team) (?:privately )?(?:verify|test|measure|check|reproduce|compare|record|rehearse|inspect|retest|validate)\b/iu.exec(request);
  return !check || clearanceRequest.test(request.slice(0,check.index).replace(/\bready\b/giu,'')) ||
    clearanceRequest.test(request.slice(check.index));
}

// Keep QA reports tied to build IDs. Use a new request with
// fixed guidance on retry. Never copy a rejected answer into the retry.
const signingData=/\b(?:pass(?:words?|phrases?)|credentials?|(?:signing|private|upload|keystore|api|access)[ _-]*keys?|key[ _-]*stores?|client[ _-]*secrets?|(?:access|authentication|bearer|session|signing)[ _-]*tokens?|(?:provisioning|signing) profiles?|p12|pfx)\b/iu;
const clearance=/\b(?:(?:can|may|should|could) (?:now |safely |also )?(?:be (?:uploaded|shared|posted|published|added|listed|released|distributed)|go (?:live|on|up)|appear (?:on|in)|(?:publish|upload|send|share|distribute|post|ship|announce|release) (?:the|this|these|it|them))|(?:ready|cleared|authorized|approved|safe) (?:for|to) (?:public\w*|distribution|publ\w*|ship|launch|release|posting|share)|meets all criteria|permission (?:is )?granted)\b/iu;
const verdict=/(?:^|[.!?\n] +|^[-*\d. ]+)(?:go ahead(?: and)? |(?:you|we) (?:can|may|should) (?:now )?)?(?:publish|post|announce|ship|release|upload|send|share) (?:this|the|it|these|them|that|those|an?|your|our)\b/imu;

// A review may propose a check. A model must never promote a team member to
// final approver or report a permission it has not received.
const substitute=/\b(?:project lead|producer|coordinator|reviewer|qa|director|agent) (?:must|will|can|may|should|has to) (?:finally )?(?:authori[sz]e|approve|grant permission|sign off on)\b/iu;
function inventsApproval(answer){
  if(substitute.test(answer))return true;
  const approval=/\b(?:is|are|was|were|been|previously|already|and) (?:already )?(?:approved|authori[sz]ed|cleared)\b|\b(?:creator|owner) (?:has |already )?(?:approved|authori[sz]ed|signed off)\b/iu;
  return answer.split(/[.!?\n;]|\bbut\b/iu).some(part=>{
    const result=approval.exec(part);
    if(!result)return false;
    return !/\b(?:if|until|once|unless|after|check|confirm|verify|ask|ensure|whether|when|assuming|no|never)\b/iu.test(part.slice(0,result.index));
  });
}

export function releaseGuard(role,question,review,context={}) {
  if(role.team!=='Release & Distribution' && role.id!=='launch-producer')return review;
  const {limit,brief,guides,history,decisions}=context;
  if(!brief && !limit && !guides?.length && !history?.length && !decisions?.length &&
      question.length<=420 && !separateWork.test(question) && !audience.test(question) &&
      !signingData.test(question)) {
    const display=displayReview(role,question);
    if(display){
      const previous=review;
      review={...previous,...display,
        guidance:[previous?.guidance,display.guidance].filter(Boolean).join(' '),
        check:answer=>previous?.check?.(answer)??display.check(answer)};
    }
  }
  const direct=asksForClearance(withoutSchedule(question));
  if(direct && !brief && !guides?.length && !history?.length && !decisions?.length &&
      question.length<=510 && !separateWork.test(question))return audienceReview(role,question,limit);
  if(!direct && !limit && !brief && !history?.length && !guides?.length && !decisions?.length &&
      !review?.format && question.length<=510 && !separateWork.test(question) && !signingData.test(question)){
    const plan=privateReview(role,question);
    if(plan)return plan;
  }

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
      if(inventsApproval(plain))return 'The creator owns final permission for each file, audience and destination. Describe how to confirm it without assuming it was granted.';
      if(clearance.test(plain)||((direct||audience.test(plain))&&verdict.test(plain)))return caution;
      return review?.check?.(answer);
    },
    fallback
  };
}

// A display-only question can mention a working save or an in-sync track.
// Offer visual evidence only. Mixed requests still get the whole brief.
function displayReview(role,question) {
  if(/\b(?:already decided|examples?|other options?|alternatives?|write|draft|code|scripts?|settings?|commands?|api|manual\w*|sources?|citations?|list of|previous|why)\b|[<>{}]/iu.test(question))return;
  if(role.id==='ios-release-specialist' &&
      /\b(?:camera cutout|safe areas?|notch|home indicator|insets?|rounded corners?|dynamic island)\b/iu.test(question) &&
      /\b(?:button\w*|toolbars?|controls?|actions?|menus?|tap\w*|labels?|bounds?|panels?)\b/iu.test(question)){
    const topic=question.replace(/\b(?:a |the |our )?(?:save|saving|saves) (?:is |are )?(?:works?|working|fine|verified|ok)\b/giu,'');
    if(/\b(?:sav\w+|persist\w*|interrup\w*|load\w*|resume|progress|state|keyboard|sound|data)\b/iu.test(topic))return;
    return focusOn('Test layout and touch only. Keep any save or recovery procedure out of this check.',
      [/\b(?:physical|real|hardware)\b/iu,/\b(?:safe|insets?|bounds?)\b/iu,/\b(?:taps?|press\w*|activat\w*|touch\w*|hit)\b/iu],
      /\b(?:sav\w*|progress|interrup\w*|cold launch|commit|home screen)\b/iu,
      'Use the affected physical device with the signed build. Record the build ID, model, OS and orientation. Compare the control and touch target to the live safe insets. Rotate through supported orientations and activate the control each time. Save a redacted capture of any clipping or missed tap.');
  }
  if(role.id==='film-delivery-specialist' &&
      /\b(?:encod\w*|compress\w*|file|exports?|delivery|movies?|films?|video)\b/iu.test(question) &&
      /\b(?:black\w*|crush\w*|shadows?|highlights?|dark\w*|gr[ae]y (?:steps?|scale|ramp|staircase|patches)|tonal|white clipping)\b/iu.test(question) &&
      /\b(?:compare|tell|measure|show|confirm|evidence|test\w*|check\w*|inspect|prove|verify|locate)\b/iu.test(question)){
    const topic=question.replace(/\b(?:audio|dialogue|sound|picture) (?:is |stays? )?(?:already )?(?:in (?:perfect )?sync|aligned|fine)\b|\bsync (?:is |looks )?(?:fine|good|correct|perfect)\b/giu,'');
    if(/\b(?:audio|dialogue|sound|sync\w*|drift\w*|delay\w*|timing|offset|caption\w*|titles?|credits?|flicker|compression settings?)\b/iu.test(topic))return;
    return focusOn('Address only the requested picture comparison. Show how to inspect the same tonal steps on a matched display. Leave clocks, sync tests and sound out.',
      [/\b(?:master|original|approved)\b/iu,/\b(?:decod\w*|encod\w*|deliver\w*|export\w*|compress\w*)\b/iu,/\b(?:display|output range|transforms?|waveform|levels?)\b/iu],
      /\b(?:drift\w*|sync\w*|timestamps?|sound|audio|timing|frame rate|subtitles?|caption\w*)\b/iu,
      'Match one frame of the approved master and the exact delivery file. Keep the crop, display, range interpretation and color transform fixed. Compare each marked patch in the decoded image. If the steps remain distinct there but merge in a player, check its output range before re-encoding.');
  }
}

function focusOn(guidance,required,unrelated,fallback) {
  return {guidance:guidance+' '+fallback,allowFirstCheck:false,fallback,
    check(answer) {
      if(unrelated.test(answer)||!required.every(test=>test.test(answer)))return guidance;
    }};
}
