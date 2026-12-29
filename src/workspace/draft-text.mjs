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
