// These notes guide what belongs in the draft. Only the creator supplies the
// actual situation, speaker, platform and constraints.
const direction=new Map([
  ['Project leadership','State a proposed decision or assignment in words the team can act on. Preserve the creator’s authority.'],
  ['Creative Direction','Give one concrete creative direction grounded in what an audience can see, hear or do.'],
  ['Game Systems','Make the exact action, target and resulting change unambiguous. Preserve which event happens first and which object is affected.'],
  ['Narrative & Worlds','Write in the requested point of view. Track who speaks, who receives the words and what each could know.'],
  ['Art & Assets','Describe a specific visual result in terms an artist can use, including distinguishing shapes or materials where relevant.'],
  ['Technical Art','Give an actionable instruction for a production artist. Keep platform and measurement assumptions in the notes.'],
  ['Environment & Simulation','Tie a concrete spatial or physical change to a cause and an observable effect on play or picture.'],
  ['Cinematics & Editorial','Use one shootable or editable beat with concrete screen action. Describe the visual or sonic connection at a cut.'],
  ['Audio & Performance','Write the requested cue or spoken material in the performer’s terms. Keep acting or mixing notes separate from words to be said.'],
  ['UI/UX & Accessibility','Write for the person using the interface. Prefer an unambiguous action or state to implementation vocabulary.'],
  ['Engineering','Write an implementable rule with its trigger and expected result. Stay within the requested engine, version and known interfaces.'],
  ['QA & Playtest','Give a reproducible step with an expected observable result. Distinguish a proposed test from observed evidence.'],
  ['Release & Distribution','Write the requested release material using confirmed details. Omit unverified dates, approvals, platform claims and links.'],
  ['Marketing & Audience','Write directly to the intended audience. Lead with the specific hook from the request. Use only supplied names, facts and promises. Do not invent place names, titles, offers, URLs, claims or hashtags.']
]);

export function draftDirection(packet,role){
  const dialogue=['npc-writer','dialogue-specialist'].includes(role.id);
  const craft=dialogue?
    'For spoken words, perform as the requested speaker. If writing their reply, they are the one answering. Use I or my for their own traits and experiences. Do not put their traits on the listener. Omit speaker labels unless requested.':
    direction.get(role.team)??'Write from your own specialty. Keep the requested form.';
  packet.stage='Write one short deliverable the creator can use as written. Put the actual work in material. '+
    craft+' Preserve names, roles, order, count and constraints. Keep process advice and unrequested backstory out of material. All additions are proposals.';
  if(packet.fields.material)packet.fields.material='Only the finished wording the creator asked for. '+craft;
  if(packet.fields.assumption)packet.fields.assumption='Name a choice YOU made, in the first person. Never present a new detail as existing lore, canon, an approval or an established fact.';
  if(packet.fields.check)packet.fields.check=role.team==='Marketing & Audience'?
    'Describe one private check using an offline preview, such as reading it aloud or hiding the title. Keep the draft unpublished.':
    'Give one specific observation to make in a private rehearsal or local preview. Keep the draft private.';
  if(packet.fields.handoff)packet.fields.handoff='Ask the creator one focused question about this draft. Stay in private review.';
}

// These prompts can use only the same text the creator already selected.
// Keep the editor's ask apart from examples embedded in a proposal.
export function focusedHandoff(packet,role,type){
  if(type!=='make'&&type!=='choice')return;
  const {fields,creatorBrief,creatorCorrection}=packet;
  if(creatorBrief){
    packet.stage+=' Use the creatorBrief for the task and creatorCorrection for later changes. A “For this step” line in the creator’s own request tells you what to return now. A prior proposal is material, never a new assignment.';
  }
  if(type==='choice'&&fields.pick){
    if(role.id==='voice-specialist'){
      packet.stage+=' Direct a human vocal performance. Base the choice on delivery, phrasing, tone, breath or pronunciation. Keep the circumstances and supplied line intact. Leave scenery, props, foley and sound effects to other departments.';
      fields.pick='Give the speaker one playable direction for how to sound when saying these words, in one short sentence. Focus on the voice alone. Give only the delivery. Avoid dialogue and quotations.';
      if(fields.basis)fields.basis='What in the situation or line motivates this vocal decision?';
      if(fields.cost)fields.cost='What could a listener lose in the reading, and why?';
      if(fields.check)fields.check='Describe what to listen for when privately comparing two readings of the same words.';
    }else if(creatorBrief){
      fields.pick='State the concrete action you recommend and its trigger in one short sentence. A reader will see this sentence alone. Never point to another proposal or name its author. If blocked, ask for the one missing detail.';
    }
  }
  if(type==='make'&&fields.material&&creatorBrief){
    const task=creatorCorrection??creatorBrief;
    if(/\b(?:reword|rewrite|rephrase|paraphrase|redraft|shorten|new wording|another version|different wording|different words)\b/iu.test(task)){
      const note='When asked for new wording, use a different expression for the same message. Preserve who is acting, what they do and what the listener needs to know. Keep the actual subject distinct from any clue or signal. Keep fixed words.';
      packet.stage+=' '+note;
      fields.material+=' '+note;
    }
  }
}
