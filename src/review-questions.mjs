import {selectedPhrases} from './bloodshot/word-lock.mjs';

// Keep the complete draft visible in Canvas. A separate reply to an
// unchanged draft gets just the shared facts and one person's question.
export function reviewQuestions(lines,asks){
  const shared=lines.join('\n');
  return {crew:Object.keys(asks),question:[shared,...Object.values(asks)].join('\n'),parts:{shared,asks}};
}

export function reviewPart(draft,goal,roleId){
  if(!draft?.parts)return;
  // A browser normalizes a multiline textarea, then form encoding may
  // restore CRLF. Compare on the same lines without rewriting the source.
  const lines=text=>text.replace(/\r\n?/gu,'\n');
  const message=lines(goal);
  const unchanged=text=>typeof text==='string'&&lines(text)===message;
  const parts=unchanged(draft.question)?draft.parts:unchanged(draft.direction)?draft.selectedParts:
    unchanged(draft.alternative)?draft.alternativeParts:selectedPhrases(draft,message);
  if(!parts)return;
  const {shared,asks}=parts;
  if(!Object.hasOwn(asks,roleId))return;
  if(draft.subject?.startsWith('script.')&&parts.screenplay){
    const {facts,text}=parts.screenplay;
    return {kind:'script',shared:facts,ask:asks[roleId],...(text&&{scriptText:text}),
      ...(parts.screenplay.alternative&&{scriptAlternative:true,spoken:parts.screenplay.spoken})};
  }
  if(parts.retest&&draft.subject?.startsWith('retest.'))return {kind:'retest',shared,ask:asks[roleId],retest:parts.retest};
  if(parts.continuity&&draft.subject?.startsWith('continuity.'))return {kind:'continuity',shared,ask:asks[roleId],continuity:parts.continuity};
  if(parts.landing&&draft.subject?.startsWith('landing.'))return {kind:'landing',shared,ask:asks[roleId],landing:parts.landing[roleId]};
  if(parts.route&&draft.subject?.startsWith('route.'))return {kind:'route',shared,ask:asks[roleId],route:parts.route};
  if(parts.shoot&&draft.subject?.startsWith('shoot.'))return {kind:'shoot',shared,ask:asks[roleId],shoot:parts.shoot};
  if(parts.breakdown&&draft.subject?.startsWith('breakdown.'))return {kind:'breakdown',shared,ask:asks[roleId],breakdown:parts.breakdown};
  if(parts.preview&&draft.subject?.startsWith('sampler.'))return {kind:parts.preview.words?'opening':'sampler',shared,ask:asks[roleId],preview:parts.preview};
  if(parts.take&&draft.subject?.startsWith('slate.'))return {kind:'slate',shared,ask:asks[roleId],take:parts.take};
  if(parts.challenge&&/^(?:connection|opinion)\./u.test(draft.subject))return {kind:'connection',shared,ask:asks[roleId],challenge:parts.challenge};
  if(parts.leadTests&&draft.subject?.startsWith('passlead.'))return {kind:'starter',shared,ask:asks[roleId],
    menu:Object.keys(parts.leadTests),leadTests:parts.leadTests};
  if(parts.starter&&/^(?:starter|draftpair)\./u.test(draft.subject))return {kind:'starter',shared,ask:asks[roleId],menu:parts.starter[roleId],
    ...(parts.watchTests&&{watchTests:parts.watchTests[roleId]}),
    ...(parts.exercises&&{exercises:parts.exercises[roleId]})};
  if(draft.subject?.startsWith('variant.'))return {kind:'variant',shared,ask:asks[roleId]};
  if(draft.subject?.startsWith('pitch.'))return {kind:'pitch',shared,ask:asks[roleId]};
  if(parts.improvement&&draft.subject?.startsWith('improve.'))return {kind:'improve',shared,ask:asks[roleId],improvement:parts.improvement[roleId]};
  if(parts.acting&&draft.subject?.startsWith('acting.'))return {kind:'acting',shared,ask:asks[roleId],direction:parts.acting};
  if(parts.finish&&draft.subject?.startsWith('finish.'))return {kind:'finish',shared,ask:asks[roleId],differences:parts.finish};
  if(draft.subject?.startsWith('framing.')&&parts.framing?.[roleId])
    return {kind:'framing',shared,ask:asks[roleId],framing:parts.framing[roleId]};
  if(parts.playable&&draft.subject?.startsWith('detail.')){
    const words=!!parts.playable.writers?.includes(roleId);
    return {kind:'detail',shared:draft.parts.shared,ask:asks[roleId],
      playable:{words,...(parts.playable.listening?.[roleId]&&{listening:parts.playable.listening[roleId]}),
        ...(words&&{original:parts.playable.original,terms:parts.playable.terms??[]})}};
  }
  if(parts.recut&&draft.subject?.startsWith('recut.'))return {kind:'recut',shared,ask:asks[roleId],choices:parts.recut};
  if(parts.join&&draft.subject?.startsWith('join.'))return {kind:'join',shared,ask:asks[roleId],join:parts.join};
  const cut=draft.subject?.startsWith('cut.');
  return {shared,ask:asks[roleId],...(cut&&{kind:'cut'}),
    ...(parts.mixCheck&&draft.subject?.startsWith('mix.')&&{kind:'mix',mixCheck:parts.mixCheck}),
    ...(parts.reading&&draft.subject?.startsWith('reading.')&&{kind:'reading',reading:parts.reading}),
    ...(draft.subject?.startsWith('transition.')&&{kind:'transition',lines:parts===draft.selectedParts,transition:parts.transition}),
    ...(cut&&roleId==='editor'&&draft.parts.timing&&{timing:draft.parts.timing}),
    ...(cut&&roleId==='sound-effects-designer'&&{listening:draft.parts.listening}),
    ...(cut&&roleId==='gameplay-designer'&&draft.parts.timer&&{timer:draft.parts.timer})};
}
