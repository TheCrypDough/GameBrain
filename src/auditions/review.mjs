export function auditionReview(take,reading){
  const {id,pair,version,checks}=take;
  const assembly=[
    `${checks.filter(c=>c.passed).length}/${checks.length} scripted checks · hearing radius ${pair.radius} m`,
    `${Object.keys(pair.first.recordings).length+Object.keys(pair.second.recordings).length} selected recordings`
  ];
  if(reading){
    const rows=reading.rows;
    assembly.push(`${rows.length} lines · ${rows.filter(r=>r.source==='fallback').length} fallbacks · slowest reply ${Math.max(...rows.map(r=>r.ms))} ms`);
  }
  const question=`Two characters, one signal. The operator must light the lamp before the conductor can ring for departure.\n${assembly.join('\n')}\nNPC Writer and performance director, suggest a listening test for distinct voices. Behavior engineer, check what happens if the player interrupts the line or walks out. Voice specialist, flag a recovery cue. Preserve one strength and suggest one change we can test.`;
  return {title:pair.title,version,assembly,question,link:'/auditions/'+id+(reading?'#reading-'+reading.id:''),
    reopen:'Open the character test',disclosure:'The draft includes test counts and the rules of the set. It leaves out actor names, private facts, questions, replies and recordings.',
    crew:['npc-writer','npc-behavior-engineer','dialogue-performance-director','voice-specialist']};
}
