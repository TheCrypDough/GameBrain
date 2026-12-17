// For transport tests. Live specialist rehearsals use the same schemas.
export function researchReply(properties) {
  if (properties?.passage) return { passage: properties.passage.enum[0], check: properties.check.enum[0] };
  if (properties?.startWith) return { startWith: properties.startWith.enum[0], focus: 'order',
    question: 'Does the change line up with the original cue?' };
  if (properties?.regression && properties?.expected) return {
    change: 'Shift one cue.', expected: 'Look for one signal.', undo: 'Move the cue back.', regression: 'Check the first signal again.'
  };
}
