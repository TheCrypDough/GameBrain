import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { StudioError } from './studio-fields.mjs';
import { verifiedRecording } from './sound-comparison.mjs';
import { canConsultSpecialists } from './specialist-roster.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';
import { canRehearse } from './voice-auditions.mjs';
import { voiceProviders } from './voice-runner.mjs';
import { checks, contrast, deliveryLabel, fit, lineLimit, seconds } from './voice-direction.mjs';

export const auditionStyle = await readFile(new URL('./voice-audition.css', import.meta.url), 'utf8');
const player = (await readFile(new URL('./voice-audition.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

const field = (name, value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const scopeFields = scope => field('scopeId', scope.id) + field('requestId', randomUUID());
const runNow = scope => scope.mode === 'yolo';
const script = (label, placeholder, value = '') => `<label>${label}
  <textarea name="script" rows="2" required maxlength="${lineLimit}" dir="auto" placeholder="${placeholder}">${e(value)}</textarea></label>`;

function briefing(base, path, { voices, scope, localText, canRender, review, character }) {
  const request = review?.request;
  if(review?.quest) character={name:request.character,line:request.line,questCue:request.questCue,quest:review.quest};
  const available = canRender && voices.length;
  const ready = available && canRehearse(scope) && localText && canConsultSpecialists(scope);
  return `<div class="audition-brief">
    <h2>${request ? 'Try another reading' : 'Direct a line'}</h2>
    <p>Give the character a reason to speak. The crew will change one setting so you can hear what it does.</p>
    ${character?.quest?`<p><a href="${e(character.quest.link)}">Quest v${character.quest.version} · ${e(character.quest.title)}</a></p>
      <p class="muted">The specialists get the speaker, this line, your intention and the time limit. Other replies and your playthrough stay private.
        <a href="${path}">Audition a different line</a>.</p>`:''}
    ${character?.script ? `<p><a href="${e(character.script.link)}">Screenplay v${character.script.version}</a> · ${e(character.name)}</p>
      <blockquote dir="auto">${e(character.line)}</blockquote>
      <p class="muted">The team gets this speaker and line with the intention you enter. The rest of the scene stays private.
        <a href="${path}">Write a different line</a>.</p>` : ''}
    ${!ready ? `<div class="audition-missing"><h3>Set up local readings</h3>
      ${!available ? '<p>Enable Kokoro or eSpeak NG with FFmpeg and FFprobe on the Studio host.</p>' : ''}
      ${!localText ? '<p>Connect a local text model for the three specialists.</p>' : ''}
      ${!canConsultSpecialists(scope) || !canRehearse(scope) ? `<p><a href="${base}/missions?agents=1#scope">Set project permissions</a>.
        Allow Plan for Local specialist conversations and Render for the Voice and Narration Specialist.</p>` : ''}
      </div>` : `<form action="${path}" method="post">${scopeFields(scope)}
      ${character?.quest ? field('questCue',character.questCue) : ''}
      ${character?.script ? field('scriptCue',character.scriptCue) : ''}
      ${character?.card ? `${Object.entries(character.card).map(([key, value]) => field(key, value)).join('')}
        <p><a href="${base}/characters">Live characters</a> · ${e(character.card.cardLine)} · v${e(character.card.cardVersion)}</p>
        <p class="muted">The team gets this name and line without the character’s profile. <a href="${path}">Write a different line</a>.</p>` : ''}
      <div class="audition-fields"><label>Character<input name="character" dir="auto" required maxlength="80" placeholder="Mina, lighthouse keeper"
        value="${e(character?.name ?? request?.character ?? '')}"${character ? ' readonly' : ''}></label>
      <label>Time in seconds<input name="seconds" type="number" inputmode="decimal" min="0.5" max="60" step="0.01" required value="${request ? request.targetMs / 1000 : '3'}"></label></div>
      ${character?.script ? field('script',character.line) : character ? `<label>Spoken line<textarea name="script" rows="2" dir="auto" readonly>${e(character.line)}</textarea></label>`
        : script('Spoken line', 'Three boats out. I count two lights.', request?.line)}
      <label>What does the character want?
        <textarea name="intent" required rows="2" dir="auto" maxlength="240" placeholder="Keep the rescue crew calm while you count again.">${e(request?.intent ?? '')}</textarea></label>
      <label>Local rehearsal voice<select name="voice">${voices.map(voice =>
        `<option value="${e(voice.provider)}:${e(voice.id)}"${request?.voice.id === voice.id ? ' selected' : ''}>${e(voice.name)} · ${e(voiceProviders[voice.provider])}</option>`).join('')}</select></label>
      ${voices.some(v => v.provider === 'kokoro') ? '<p>Kokoro compares two paces. Listen for the pause before the most important word.</p>' : ''}
      <p class="muted">These synthetic readings help you block the timing before you record a performance. The line stays on this host.</p>
      <button class="action">${runNow(scope) ? 'Run both readings' : 'Draft audition mission'}</button>
    </form>`}
  </div>`;
}

// Both strips use the same origin, amplitude scale and end marker.
function waveform({ peaks, playbackMs }, target, end) {
  const width = playbackMs * 960 / end;
  const position = target * 960 / end;
  const bars = peaks.map((peak, i) => {
    const half = Math.max(0.7, Math.sqrt(peak / 256) * 44);
    return 'M' + ((i + 0.5) * width / peaks.length).toFixed(2) + ' ' + (50 - half).toFixed(1) + 'v' + (half * 2).toFixed(1);
  }).join('');
  return `<svg class="audition-wave" aria-hidden="true" viewBox="0 0 960 100" preserveAspectRatio="none">
    <path d="${bars}" stroke="currentColor" stroke-width="${(width / peaks.length * 0.76).toFixed(2)}"/>
    <path class="audition-mark" d="M${Math.min(958, position).toFixed(2)} 0v100"/>
    <path data-playhead data-end="${width.toFixed(3)}" d="M1 0v100" visibility="hidden"/>
  </svg>`;
}

function reading(path, { review, scope, voices, canPin, canRender, recordings, stages }, pick, end) {
  const { id, takes, request } = review;
  const take = takes[pick];
  const href = path + '/' + id;
  const audio = path.slice(0, path.lastIndexOf('/')) + '/' + take.id;
  const evidence = field('pick', pick) + field('takeId', take.id);
  const reusable = canRender && canRehearse(scope) && voices.some(v => v.id === request.voice.id);
  return `<section class="audition-reading" data-take="${pick}" aria-label="Take ${pick}">
    <div class="audition-label">${recordings ? `<h2>Take ${pick}</h2>` : `<h3>Take ${pick}</h3>`}
      <span>${seconds(take.playbackMs)} · ${fit(take.playbackMs, request.targetMs)}</span></div>
    <div class="audition-player">
      <button hidden type="button" data-play>Play ${pick}</button>
      ${waveform(take, request.targetMs, end)}
      <audio controls preload="none" aria-label="Reading ${pick}" src="${recordings ? recordings[pick] : audio + '/preview'}"></audio>
    </div>
    <div class="audition-meta"><span>${deliveryLabel(review[pick])}</span>
      <button type="button" data-replay hidden>Restart ${pick}</button></div>
    ${recordings ? '' : `<details><summary>Use take ${pick}</summary>
      ${canPin&&review.quest?`<form method="post" action="${href}/quest">${evidence}
        <button class="action">Pin ${pick} and return to the reply</button>
        <p class="muted">Open the pinned voice in Quest v${review.quest.version} · ${e(review.quest.title)}. Review the selection there before assigning it.</p>
      </form>`:''}
      ${canPin&&stages?.length?`<div class="audition-stages">
        <p>Choose a stage, then place this line at the playhead.</p>
        ${stages.map(v=>`<a href="${path.slice(0,path.indexOf('/content/voice/'))}/actors/${v.take}/stage/${v.id}#reading-${take.id}" target="_blank" rel="noopener">Take ${pick} on ${e(v.title)} · Scene ${v.number} ↗</a>`).join('')}
      </div>`:''}
      ${canPin ? `<form method="post" action="${audio}/library"><button class="quiet">Pin ${pick} to Library</button>
        <span class="muted">Choose this MP3 when you add audio to a cut.</span></form>` : ''}
      ${reusable ? `<form method="post" action="${href}/reuse">${evidence}${scopeFields(scope)}
        ${script('Next line with ' + pick + '’s settings', 'Keep your radio on.')}
        <button class="action">${runNow(scope) ? 'Record the next line' : 'Draft the next line'}</button>
      </form>` : ''}
      <form method="post" action="${href}/direction">${evidence}${field('decisionId', randomUUID())}
        <label>Why keep ${pick}?<textarea name="reason" dir="auto" required maxlength="240" rows="2"></textarea></label>
        <p class="muted">Share the character name, settings and your reason with the project team. The recording and script stay here.</p>
        <button class="quiet">Save direction to project decisions</button>
      </form>
    </details>`}
  </section>`;
}

function comparison(path, options) {
  const { review } = options;
  const { request, A, B, advice, takes } = review;
  const { targetMs, voice } = request;
  const end = Math.max(targetMs, ...Object.values(takes).map(take => take.playbackMs));
  return `<div class="audition-comparison">
    <div class="audition-label"><h2 dir="auto">${e(request.character)}</h2><span>${e(voice.name)} · ${e(voiceProviders[voice.provider])}</span></div>
    ${review.quest?`<p><a href="${e(review.quest.link)}">Quest v${review.quest.version} · ${e(review.quest.title)}</a></p>`:''}
    ${review.script ? `<p><a href="${e(review.script.link)}">Screenplay v${review.script.version}</a> · ${review.script.current?'In production':'Earlier production choice'}</p>` : ''}
    ${request.card ? `<p class="muted">Saved ${e(request.card.cardLine)} · v${e(request.card.cardVersion)}</p>` : ''}
    <blockquote dir="auto">${e(request.line)}</blockquote><p dir="auto">${e(request.intent)}</p>
    ${B ? `<p class="audition-focus">${advice ? `<strong>Try ${advice.pick} first.</strong> ` : ''}${contrast(A, B, voice.provider)}</p>` : ''}
    ${Object.keys(takes).length ? `<p class="audition-target">End mark · ${seconds(targetMs)}</p>` : ''}
    ${Object.keys(takes).map(pick => reading(path, options, pick, end)).join('')}
    <p data-player-error role="status"></p>
  </div>`;
}

function team(base, path, { review, canRender }) {
  const { advice, replies, takes, id, state, failed } = review;
  const mission = base + '/missions/' + id;
  return `<div class="audition-crew">
    ${advice ? `<div class="audition-advice"><h2>Audio &amp; Performance Lead</h2>
      <p>${checks[advice.check]}</p>
      <p class="muted">The team compared timing and text. You judge the performance.</p></div>` :
      `<p><a class="action" href="${mission}">${failed ? 'Check the interrupted audition' : state === 'draft' ? 'Review the mission' : 'Check progress'}</a></p>`}
    <details class="audition-notes"><summary>Team notes · ${replies.length} of 3</summary>
      ${replies.map(reply => `<h3>${e(reply.name)}</h3><p>${e(reply.answer)}</p>`).join('')}
      <a href="${mission}">Open mission</a></details>
    ${takes.B && canRender ? `<form action="${path}/${id}/download" method="post">
      <button class="quiet">Download offline comparison</button>
      <span class="muted">One HTML file with the spoken line, both MP3s, settings and timing. Your intention and team notes stay here.</span></form>` : ''}
  </div>`;
}

export async function offlineAudition(review, getAudio, reviewMedia) {
  const { takes, request, A, B } = review;
  if (!takes.A || !takes.B || !reviewMedia) throw new StudioError('Complete both local readings before downloading.', 409);
  const recordings = {};
  for (const [pick, take] of Object.entries(takes)) {
    const audio = getAudio(take.id);
    if (take.sha256 !== audio.sha256) throw new StudioError('Reopen the original voice comparison.', 409);
    recordings[pick] = 'data:audio/mpeg;base64,' + await verifiedRecording(audio, reviewMedia, 'audio/mpeg');
  }
  const end = Math.max(request.targetMs, takes.A.playbackMs, takes.B.playbackMs);
  const hash = createHash('sha256').update(player).digest('base64');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; media-src data:; base-uri 'none'; form-action 'none'">
    <title>Two readings · GameBrain</title>
    <style>:root{color-scheme:dark;--canvas:#141514;--panel:#1c1e1b;--ink:#f5f1e7;--muted:#bbb9ae;--rule:#3a3c34;--accent:#f3bf67}
    *{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--canvas);font:1rem/1.5 system-ui,sans-serif}
    main{margin:auto;max-width:44rem;padding:clamp(1rem,4vw,3rem)}h1{font-size:1.6rem;margin:.65rem 0}
    header{color:var(--muted)}button{font:inherit;cursor:pointer}button:focus-visible{outline:2px solid var(--ink);outline-offset:3px}
    .muted{color:var(--muted)}${auditionStyle}</style></head>
    <body><main class="voice-audition audition-comparison">
      <header>GameBrain · ${e(voiceProviders[request.voice.provider])} · ${e(request.voice.name)}</header>
      <h1>Two readings</h1>
      <blockquote dir="auto">${e(request.line)}</blockquote>
      <p>${contrast(A, B, request.voice.provider)}</p>
      <p class="audition-target">End mark · ${seconds(request.targetMs)}</p>
      ${['A', 'B'].map(pick => reading('', { review, recordings }, pick, end)).join('')}
      <p data-player-error role="status"></p>
      <p class="audition-advice">Which reading would you keep? Try the next line aloud as the recording ends.</p>
    </main><script>${player}</script></body></html>`;
}

export function auditionPage(project, options) {
  const { review, recent } = options;
  const base = projectPath(project.id);
  const path = base + '/content/voice/auditions';
  return layout('Voice auditions', `<div class="voice-audition">
    <div class="stage-heading"><a class="back" href="${base}/content">← Content Studio</a>
      <h1>Voice auditions</h1><p>${e(project.title)} · <a href="${base}/content/voice">All voice takes</a> · <a href="${base}/characters">Live characters</a></p></div>
    <div class="audition-layout">
      ${review ? comparison(path, options) : briefing(base, path, options)}
      <div class="audition-side">
        ${review ? `${team(base, path, options)}
        <details><summary>Try another reading</summary>${briefing(base, path, options)}</details>` : `<h2>Who does what?</h2>
        <ol><li><strong>Voice Specialist</strong> sets the first reading’s pace, pitch and spacing.</li>
        <li><strong>Dialogue Performance Director</strong> changes one of those to test a different intention.</li>
        <li><strong>Audio &amp; Performance Lead</strong> checks both lengths and gives you a listening exercise.</li></ol>`}
        ${recent.length ? `<h2>Recent auditions</h2><ul>${recent.map(row => `<li><a href="${path}/${e(row.id)}"
          ${review?.id === row.id ? 'aria-current="page"' : ''} dir="auto">${e(row.title)}</a>
          <p class="muted" dir="auto">${e(Array.from(row.line).slice(0, 60).join(''))}${Array.from(row.line).length > 60 ? '…' : ''}</p></li>`).join('')}</ul>` : ''}
      </div>
    </div>
    ${review ? '<script src="/voice-audition.js" defer></script>' : ''}
  </div>`, 'studio');
}
