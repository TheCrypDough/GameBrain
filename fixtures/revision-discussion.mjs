import assert from 'node:assert/strict';

// Validate the request for both the scripted and live film crews.
export function revisionReply(packet, request, live) {
  assert.doesNotMatch(JSON.stringify(packet),
    /Both versions led me|The echo leads to the other ending|The bell lands after|\.mp4|manifest|clipId|revisionId|experimentNoteId|position_ms/iu);
  const { sourcePost, canvasReply, canvasReference } = packet;
  const post = sourcePost ?? canvasReply;
  assert.doesNotMatch(post.text, /Earlier suggestion/u);
  if (!post.precedingQuestion) {
    if (packet.assignments) assert.equal(canvasReference.priorIdea.status, 'unverified');
    else assert.equal(canvasReference.priorIdea, undefined);
  }
  assert.ok(canvasReference.evidence && !canvasReference.evidence.includes('\n'));
  assert.doesNotMatch(JSON.stringify(packet), /Private rehearsal note/u);
  if (canvasReference.view.source === 'preview') {
    assert.match(canvasReference.evidenceLimit, /render settings describe the layers/u);
    assert.deepEqual(canvasReference.view, { source: 'preview', marked: true });
    assert.match(canvasReference.evidence, /marked moment/u);
    assert.match(canvasReference.renderSettings, /sound effect/u);
    assert.doesNotMatch(JSON.stringify(packet), /atMs|audioCues|cueStart/u);
    if (post.precedingQuestion) assert.equal(canvasReference.priorIdea.status, 'creator-tried');
    assert.ok(canvasReference.recordedChanges?.includes('Sound effect starts earlier in the selected version.'),
      JSON.stringify(canvasReference.recordedChanges));
    assert.doesNotMatch(JSON.stringify(packet), /0\.(?:950|750) s|(?:950|750)\s*ms/u);
  }
  if (packet.crew) assert.ok(request.format.properties.focus.enum.length >= 2);
  if (packet.delegatedTask?.previous) {
    if (canvasReference.view.source === 'preview') assert.match(request.format.properties.check.enum[0], /mix and muted/u);
    if (canvasReference.view.source === 'web' && canvasReference.renderSettings) {
      assert.match(canvasReference.evidenceLimit, /saved path/u);
      assert.match(request.format.properties.check.enum[0], /Trace the saved route/u);
    }
    assert.match(packet.delegatedTask.previous.text, /My idea for a copy|My pick from Studio’s suggestions/u);
    assert.match(packet.delegatedTask.previous.text, /Possible downside/u);
  }
  if (live) return live.complete(request);
  // Exercise recovery from both an incomplete handoff and an overconfident
  // one. The selected edit still needs to come from the lead's next reply.
  if (packet.edits) {
    assert.deepEqual(request.format.properties.edit.enum, packet.edits.map(item => item.id));
    assert.doesNotMatch(JSON.stringify(packet.edits), /guarantees|unfinished/iu);
    return { complete: true, message: { role: 'assistant', content: '{"edit":1,"recommendation":1}' } };
  }
  if (canvasReply?.precedingQuestion && canvasReference.view.source === 'web') {
    return { complete: false, truncated: true, message: { role: 'assistant', content: '{"revise":{"change":"unfinished' } };
  }
  const content = packet.crew ? { focus: request.format.properties.focus.enum[0] }
    : packet.assignments ? {
      recommendation: 1, contribution: { change: 'Pretend the editor wrote this.' },
      revise: { change: 'Try a shorter delay.', tradeoff: canvasReply?.precedingQuestion ? 'It guarantees clarity.' : 'Less time to react.' }
    } : packet.delegatedTask?.previous ? { check: request.format.properties.check.enum[0] } :
      { revise: { change: canvasReference.view.source === 'web' ? 'Hold the first response longer.' : 'Leave a beat before the cue.',
        tradeoff: 'A longer pause could slow the scene.' } };
  return { complete: true, message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } };
}
