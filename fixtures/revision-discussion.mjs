import assert from 'node:assert/strict';

// Validate the request for both the scripted and live film crews.
export function revisionReply(packet, request, live) {
  assert.doesNotMatch(JSON.stringify(packet),
    /Both versions led me|The echo leads to the other ending|The bell lands after|\.mp4|manifest|clipId|revisionId|experimentNoteId|position_ms/iu);
  const { sourcePost, canvasReply, canvasReference } = packet;
  assert.match((sourcePost ?? canvasReply).text, /Earlier suggestion \(unverified\)/u);
  assert.ok(canvasReference.evidence && !canvasReference.evidence.includes('\n'));
  if (canvasReference.view.ms === 750) {
    assert.match(canvasReference.evidence, /0\.750 s/u);
    assert.ok(canvasReference.recordedChanges?.includes('Sound effect starts earlier in the selected version.'),
      JSON.stringify(canvasReference.recordedChanges));
    assert.doesNotMatch(JSON.stringify(packet), /0\.950 s/u);
  }
  if (live) return live.complete(request);
  const content = packet.crew ? Object.fromEntries(packet.crew.map(member => [member.id, 'Plan a check as ' + member.role]))
    : packet.assignments ? {
      recommendation: 1, rationale: 'Try repeating the action before changing its timing.',
      revise: { change: 'Try a shorter delay.', tradeoff: 'Less time to react.' }
    } : packet.delegatedTask?.previous ? { check: request.format.properties.check.enum[0] } : 'Try the same action twice.';
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}
