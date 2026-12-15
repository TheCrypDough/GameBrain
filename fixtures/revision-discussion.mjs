import assert from 'node:assert/strict';

// Only the model is scripted. The delegation, reply chain, options and
// direction all go through the local runner and the Studio's actual routes.
export function revisionReply(packet, format) {
  assert.doesNotMatch(JSON.stringify(packet),
    /Both versions led me|The echo leads to the other ending|The bell lands after|\.mp4|manifest|clipId|revisionId|experimentNoteId|position_ms/iu);
  const { sourcePost, canvasReply, canvasReference } = packet;
  assert.match((sourcePost ?? canvasReply).text, /Earlier suggestion \(unverified\)/u);
  assert.ok(canvasReference.evidence.includes('Original · ') && canvasReference.evidence.includes('Revision · '));
  const content = packet.crew ? Object.fromEntries(packet.crew.map(member => [member.id, 'Plan a check as ' + member.role]))
    : packet.assignments ? {
      recommendation: 1, rationale: 'Try repeating the action before changing its timing.',
      revise: { change: 'Try a shorter delay.', watchFor: 'Notice when the response begins.', tradeoff: 'Less time to react.' }
    } : packet.delegatedTask?.previous ? { check: format.properties.check.enum[0] } : 'Try the same action twice.';
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}
