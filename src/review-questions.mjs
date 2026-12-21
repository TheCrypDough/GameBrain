// Keep the complete draft visible in Canvas. A separate reply to an
// unchanged draft gets just the shared facts and one person's question.
export function reviewQuestions(lines,asks){
  const shared=lines.join('\n');
  return {crew:Object.keys(asks),question:[shared,...Object.values(asks)].join('\n'),parts:{shared,asks}};
}

export function reviewPart(draft,goal,roleId){
  if(!draft?.parts||draft.question!==goal.replaceAll('\r\n','\n'))return;
  const {shared,asks}=draft.parts;
  if(Object.hasOwn(asks,roleId))return {shared,ask:asks[roleId]};
}
