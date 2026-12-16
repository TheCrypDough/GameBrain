import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { e, layout, projectPath } from '../studio-pages.mjs';
import { canRehearse } from '../voice-auditions.mjs';
import { deliveryLabel, seconds } from '../voice-direction.mjs';
import { isLocalVoice, voiceProviders } from '../voice-runner.mjs';
import { spokenParts } from './dialogue.mjs';

const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const fits = take => take.ms >= 100 && take.ms <= 12000;
const voiceUrl = (base, id) => base + '/content/voice/' + e(id) + '/preview';
const choose = (key, caption) => `<label class="check" for="keep-${key}"><input type="checkbox"
  id="keep-${key}" name="keep-${key}" value="yes" checked> ${caption}</label>`;

function auditionOptions({ base, projectId, auditions, voices }) {
  const options = [];
  for (const row of auditions.recent(projectId)) {
    let report;
    try { report = auditions.read(projectId, row.id); }
    catch (error) { if (error instanceof StudioError) continue; throw error; }
    const { request, takes } = report;
    if (!report.advice || !voices.some(v => v.provider === request.voice.provider && v.id === request.voice.id)) continue;
    const sample = request.line.length > 42 ? request.line.slice(0,41) + '…' : request.line;
    options.push(`<optgroup label="${e(request.character)} · ${e(sample)}">
      ${['A','B'].map(key => `<option value="${e(row.id)}:${key}:${e(takes[key].id)}" data-file="${voiceUrl(base, takes[key].id)}"
        data-direction="${e(request.voice.name)} · ${e(voiceProviders[request.voice.provider])} · ${e(deliveryLabel(report[key]))}">Take ${key} · ${seconds(takes[key].playbackMs)} · ${e(request.character)}</option>`).join('')}
    </optgroup>`);
  }
  return options.join('');
}

function session(context, source, current, available) {
  const { target, lines, choices } = source;
  const { path, base, projectId, auditions } = context;
  const begin = `${base}/content/voice/auditions?cardId=${e(target.cardId)}&amp;cardVersion=${current.version}&amp;cardLine=greeting`;
  const samples = auditionOptions(context);
  const ready = available && samples && canRehearse(context.scope);
  const history = auditions.readings.recent(projectId, target.take);
  return `<div class="cast-work">
    <section class="cast-roster">
      <h2>Saved lines</h2>
      ${Object.entries(spokenParts).map(([key, label]) =>
        `<div class="cast-exchange"><strong>${label}</strong>
          ${choices[key] ? `<p dir="auto" class="muted">Player · ${e(choices[key])}</p>` : ''}
          <blockquote dir="auto">${e(lines[key])}</blockquote></div>`).join('')}
      <p class="muted">Read both replies aloud. Can you tell which choice the player made?</p>
    </section>
    <form class="cast-call" action="${path}/voice" method="post">
      <h2>Choose a reading</h2>
      ${samples ? `<div class="cast-spoken">
        <label>Original audition<select name="audition" required>
          <option value="">Listen to a take…</option>${samples}</select></label>
        <p class="muted" data-direction role="status"></p>
        <audio aria-label="Original audition sample" preload="metadata" controls hidden></audio>
      </div>` : '<p>Start with two readings of the greeting. The voice team will try a different delivery for each.</p>'}
      <a href="${begin}">Audition the greeting</a>
      ${ready ? `${field('requestId',randomUUID())}${field('take',target.take)}${field('scopeId',context.scope.id)}
        ${field('fingerprint',target.fingerprint)}
        <p>The Voice and Narration Specialist will use the selected voice and delivery settings for both replies.</p>
        <label class="check"><input type="checkbox" name="greeting" value="yes"> Also record the greeting</label>
        <p class="muted">Leave this off if the opening film already includes the line. Both readings stay on this host.</p>
        <button class="action">${context.scope.mode === 'yolo' ? 'Record the lines' : 'Draft voice mission'}</button>` :
        !available ? '<p>Enable Kokoro or eSpeak NG with FFmpeg to record these lines.</p>' :
        !canRehearse(context.scope) ? `<p>Allow Render for Voice and Narration in <a href="${base}/missions?agents=1#scope">project permissions</a>.</p>` : ''}
    </form></div>
    ${history.length ? `<section class="cast-history"><h2>Rehearsals of this conversation</h2>
      ${history.map(row => `<a href="${row.ready ? path + '/voice?take=' + e(target.take) + '&amp;review=' + e(row.id) : base + '/missions/' + e(row.id)}">
        <strong>Take ${e(row.pick)} · ${row.greeting ? '3 lines' : '2 replies'}<small>${e(row.created_at.slice(0,16).replace('T',' '))} UTC</small></strong>
        <span>${row.ready ? 'Hear the lines' : 'Open mission'}</span></a>`).join('')}</section>` : ''}`;
}

function compare(context, review, result) {
  const { path, base, take } = context;
  const { source, readings } = result;
  return `<div class="cast-work"><form class="cast-call" action="${path}/voice" method="post">
    ${field('take',take)}${field('review',review)}${field('intent','keep')}
    <h2>Hear the lines</h2>
    ${readings.map(item => `<section class="cast-spoken"><h3>${spokenParts[item.key]} · ${seconds(item.ms)}</h3>
      <blockquote dir="auto">${e(item.script)}</blockquote>
      <audio controls preload="metadata" aria-label="${spokenParts[item.key]}" src="${voiceUrl(base,item.id)}"></audio>
      ${fits(item) ? choose(item.key, item.key === 'greeting' ? 'Keep greeting' : 'Keep reply ' + item.key) : '<p>Choose a reading between 0.1 and 12 seconds.</p>'}
    </section>`).join('')}
    ${readings.some(fits) ? `<p class="muted">Pin the checked recordings to the Library and select them in the conversation. Review the scene before building.</p>
    <button class="action">Pin and open conversation</button>` : ''}
    </form><section class="cast-roster"><h2>Original take ${e(source.pick)}</h2>
      <p>After the pause, do you still recognize the same person? Listen for a change in emphasis that tells you what they want.</p>
      <a href="${base}/content/voice/auditions/${e(source.id)}">Compare original readings</a>
      <a href="${path}/voice?take=${e(take)}">Try another take</a>
      <a href="${base}/missions/${e(review)}">View mission</a>
    </section></div>`;
}

async function keep(context, fields, { authorize, pin, reviewMedia }) {
  const { projectId, cardId, auditions, take } = context;
  if (!pin || !reviewMedia) throw new StudioError('Enable the Library and media storage first.', 409);
  const check = () => {
    authorize();
    return auditions.readings.review(projectId, cardId, take, fields.review);
  };
  const chosen = check().readings.filter(item => fields['keep-' + item.key] === 'yes');
  if (!chosen.length || !chosen.every(fits)) throw new StudioError('Choose at least one line between 0.1 and 12 seconds.');
  // Check the entire set before writing a pin. A retry reuses any saved
  // version if the host stopped partway through the transfer.
  for (const item of chosen) await reviewMedia.verify(item.audio);
  for (const item of chosen) {
    check();
    await pin(projectId, item.id, item.audio, {
      title: item.title, label: 'Voice take', credit: item.voice.name, tool: voiceProviders[item.voice.provider]
    }, undefined, saved => { check(); return saved; });
  }
  return { conversation: { take, reading: fields.review, parts: chosen.map(item => item.key).join(',') } };
}

export function pickedRecordings(store, projectId, cardId, take, query) {
  if (!query.has('reading')) return {};
  const { readings } = store.missions.auditions.readings.review(projectId, cardId, take, query.get('reading'));
  const chosen = query.get('parts')?.split(',') ?? [];
  const selection = {};
  for (const item of readings) {
    if (!chosen.includes(item.key)) continue;
    const saved = store.library.savedRender(item.id, item.audio);
    const source = store.designs.voice(projectId, saved?.versionId);
    if (!source || !fits(item) || source.sha256 !== item.audio.sha256) {
      throw new StudioError('Pin the reviewed voice takes in this project first.', 409);
    }
    selection[item.key] = source.version_id;
  }
  if (!chosen.length || Object.keys(selection).length !== chosen.length) throw new StudioError('Reopen the voice rehearsal.', 409);
  return selection;
}

export async function openReadings(options) {
  const { store, runner, projectId, cardId, fields, query, authorize, reviewMedia } = options;
  const take = fields ? fields.take : query.get('take');
  const base = projectPath(projectId);
  const path = base + '/characters/' + e(cardId) + '/studio';
  const { auditions } = store.missions;
  const source = auditions.readings.script(projectId, cardId, take);
  const context = { path, base, projectId, cardId, take, auditions };
  if (fields?.intent === 'keep') return keep(context, fields, options);
  const voices = (await runner.voiceOptions?.() ?? []).filter(isLocalVoice);
  const available = Boolean(voices.length && reviewMedia && runner.validateTask);
  if (fields) {
    if (!available || fields.intent) throw new StudioError('Open the voice rehearsal with a local voice enabled.', 409);
    authorize();
    return { mission: auditions.readings.draft(projectId, cardId, fields, (task,input) => runner.validateTask(task,input)) };
  }
  const review = query.get('review');
  const body = review ? compare(context, review, auditions.readings.review(projectId, cardId, take, review))
    : session({ ...context, voices, scope: store.missions.scope(projectId) }, source, store.designs.card(projectId, cardId), available);
  return { page: layout('Voice the scene', `<div class="cast-room cast-reading">
    <a class="back" href="${path}?take=${e(take)}">← Character studio</a>
    <div class="cast-header"><div><div class="cast-byline">Voice the scene</div><h1>${e(source.target.name)}</h1></div></div>
    ${body}<script type="module" src="/cast/recordings.mjs"></script></div>`, 'studio') };
}
