// Shared between the private preview and the saved workflow. The host
// rebuilds the list from the pinned check. No hidden context is forwarded.
export function checkBrief(parts,include,ask){
  return [...parts.filter(part=>include.includes(part.key)).map(part=>part.text),ask.trim()].filter(Boolean).join('\n');
}
