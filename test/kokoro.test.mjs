import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createKokoro, kokoroVoices, mouthCues } from '../src/kokoro.mjs';
import { createVoiceRunner, isLocalVoice } from '../src/voice-runner.mjs';
import { checkDirections, deliverySettings, voiceAdvice } from '../src/voice-direction.mjs';

test('stock voices accept one local pace and the lead compares only measured duration', () => {
  const voice = kokoroVoices[0];
  const directory = join(tmpdir(), randomUUID());
  const runner = createVoiceRunner({ kokoroPython: join(directory, 'python'), kokoroModelDir: directory });
  const take = { ...voice, script: 'Keep the radio on.', delivery: { pace: 'steady' } };
  assert.equal(kokoroVoices.length, 8);
  assert.ok(kokoroVoices.every(isLocalVoice));
  assert.equal(isLocalVoice({ ...voice, provider: 'elevenlabs' }), false);
  assert.equal(isLocalVoice({ ...voice, id: 'en-us' }), false);
  runner.validate(take);
  for (const change of [{ id: 'af_unlisted' }, { provider: 'elevenlabs' }, { model: 'other' },
    { delivery: { pace:'steady', pitch:'low', spacing:'light' } }, { script: '[[command]]' }]) {
    assert.throws(() => runner.validate({ ...take, ...change }));
  }
  const brief = { provider: 'kokoro', targetMs: 2900 };
  const first = voiceAdvice('voice-specialist', brief);
  assert.deepEqual(first.format.required, ['pace']);
  assert.throws(() => first.read('{"pace":"measured","pitch":"low"}'));
  const A = first.read('{"pace":"measured"}').data.delivery;
  const second = voiceAdvice('dialogue-performance-director', { ...brief, A });
  assert.throws(() => second.read('{"change":"measured"}'));
  assert.throws(() => second.read('{"change":"linked"}'));
  const B = second.read('{"change":"steady"}').data.delivery;
  assert.throws(() => checkDirections({ A, B }));
  checkDirections({ A, B }, 'kokoro');
  assert.equal(deliverySettings(B, 'kokoro').speed, .94);
  const lead = voiceAdvice('audio-performance-lead', { ...brief, A, B, lengths: { A: 3100, B: 2500 } });
  assert.match(lead.guidance, /cannot hear/u);
  assert.match(lead.read('{"pick":"B","check":"handoff"}').answer, /0\.40 s left/u);
});

test('mouth cues keep a brief lip closure, round vowels and silence within the exact recording', () => {
  const read = (cues, samples = 6000, duration = 250) => mouthCues({ samples, cues }, duration);
  assert.equal(read([['b', 0, 10], ['ˈ', 10, 50], ['o', 50, 82], ['ʊ', 83, 125], ['ː', 125, 166],
    [' ', 166, 209], ['m', 209, 250]]), 'pouu.p');
  assert.equal(read([[' ',0,250]]), undefined);
  assert.equal(read([['e', 0, 16000]], 384000, 16000), 'e'.repeat(288));
  for (const invalid of [[['e', -1, 3]], [['e', 0, 275]], [['e', 70, 20]], [['e', 20, 30], ['a', 0, 10]],
    [['e', 0, 10, 'text']], [['hidden', 0, 100]], [[null, 0, 10]], [['w', 0, Infinity]]]) {
    assert.throws(() => read(invalid));
  }
  assert.throws(() => read([], 6000, 400));
});

test('an absent or damaged local model never triggers a different voice or a cloud request', async t => {
  assert.equal(createKokoro(), null);
  assert.throws(() => createKokoro('python', tmpdir()));
  assert.throws(() => createKokoro(process.execPath, undefined));
  const root = await mkdtemp(join(tmpdir(), 'gb-missing-voices-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const python = process.env.GAMEBRAIN_TEST_KOKORO_PYTHON ?? join(root, 'missing');
  await writeFile(join(root, 'kokoro-v1.0.int8.onnx'), 'damaged');
  const probe = createKokoro(python, root);
  assert.equal(await probe.ready(), false);
  await assert.rejects(probe.record(root, 'af_sarah', .94), error => error.message.includes('Kokoro') && !error.message.includes(root));
  const runner = createVoiceRunner({ kokoroPython: python, kokoroModelDir: root,
    request() { assert.fail('local voice must not contact a provider'); } });
  assert.deepEqual(await runner.options(), []);
  await assert.rejects(runner.draft({ voice:'kokoro:af_sarah', script:'Keep this private.', title:'One line' }), /available voice/u);
});
