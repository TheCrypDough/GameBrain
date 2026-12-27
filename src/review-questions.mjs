// Keep the complete draft visible in Canvas. A separate reply to an
// unchanged draft gets just the shared facts and one person's question.
export function reviewQuestions(lines,asks){
  const shared=lines.join('\n');
  return {crew:Object.keys(asks),question:[shared,...Object.values(asks)].join('\n'),parts:{shared,asks}};
}

export function reviewPart(draft,goal,roleId){
  if(!draft?.parts||draft.question!==goal.replaceAll('\r\n','\n'))return;
  const {shared,asks}=draft.parts;
  if(!Object.hasOwn(asks,roleId))return;
  const cut=draft.subject?.startsWith('cut.');
  return {shared,ask:asks[roleId],...(cut&&{kind:'cut'}),
    ...(cut&&roleId==='editor'&&draft.parts.timing&&{timing:draft.parts.timing}),
    ...(cut&&roleId==='sound-effects-designer'&&{listening:draft.parts.listening}),
    ...(cut&&roleId==='gameplay-designer'&&draft.parts.timer&&{timer:draft.parts.timer})};
}
