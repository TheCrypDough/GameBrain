import { randomUUID } from 'node:crypto';
import { e, layout, projectPath } from './studio-pages.mjs';
import { canConsultSpecialists } from './specialist-roster.mjs';
import { instruments, melodyText, pitchName, scoreSketch } from './score-sketch.mjs';

function sourceFields(ref) {
  if (!ref) return '';
  return `<fieldset class="sc-source">
    <legend>Choose one reply to share with the composer</legend>
    <p>${e(ref.brief)}</p>
    ${ref.cues?`<p class="muted">Film · ${e(ref.cues.film)}<br>Play · ${e(ref.cues.play)}</p>`:''}
    <input type="hidden" name="stamp" value="${ref.stamp}">
    ${ref.replies.map(row=>`<div class="sc-reply"><label><input type="radio" name="reply" value="${e(row.task)}" required> Include ${e(row.name)}</label>
      <details><summary>Read reply</summary><blockquote>${e(row.answer)}</blockquote></details></div>`).join('')}
    <p>The composer receives the brief above, any timing cues and this one reply from the crew.</p>
    <a href="score">Start without a handoff</a>
  </fieldset>`;
}

export function composerPage(project,scope,history,ref,dispatch) {
  const base=projectPath(project.id);
  const path=base+'/content/score';
  const enabled=canConsultSpecialists(scope);
  return layout('Score Composer',`<div class="sc-room">
    <div class="hero"><a class="back" href="${ref?base+'/missions/'+e(ref.id):base+'/content'}">← ${ref?'Crew handoff':'Content Studio'}</a>
      <h1>Score Composer</h1>
      <p>Write a five-note theme. Hear two variations on their own or against a film cut and a player’s turn.</p></div>
    <div class="detail-grid studio-grid">
      <section class="panel"><h2>What should the music give away?</h2>
      ${enabled?`<form action="${path}${ref?'?handoff='+e(ref.id):''}" method="post">
        <input type="hidden" name="scopeId" value="${e(scope.id)}">
        <input type="hidden" name="requestId" value="${randomUUID()}">
        ${sourceFields(ref)}
        <label>Direction<textarea required name="brief" maxlength="500" rows="4" placeholder="A ferry returns empty. Let a bowed string hint at the missing passenger. Leave the ending unresolved."></textarea></label>
        <p class="muted">Try a mood, an instrument and a question. The local model sees the project title, format and your direction. It chooses the notes. Studio plays them with synthesized instruments.</p>
        <button class="action">${scope.mode==='mission'?'Draft score mission':dispatch?'Ask the composer now':'Queue score mission'}</button>
        ${scope.mode==='mission'?'':'<p>Scoped YOLO · Plan only</p>'}
      </form>`:`<p><a href="${base}/missions?agents=1#scope">Set up Local specialist conversations</a> with a text model and allow Plan.</p>`}
      </section>
      <aside class="panel"><h2>Recent sketches</h2>
        ${history.length?`<ol class="sc-history">${history.map(row=>{
          const done=row.result==='completed';
          return `<li><a href="${done?path+'/'+row.id:base+'/missions/'+row.id}">${e(row.goal)}</a>
          <small>${done?'Listen to A and B':e(row.result??row.state)}</small></li>`;
        }).join('')}</ol>`:'<p>After your first mission, come back here to listen and export.</p>'}
        <p>For a longer track, <a href="${base}/content/music">review Google Lyria requests</a>. Paid generation needs separate approval.</p>
      </aside>
    </div></div>`,'studio');
}

function pianoRoll(take,low,high) {
  const span=high-low || 1;
  return `<svg viewBox="0 0 360 128" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" class="sc-roll" aria-label="Three seconds, low strings below the melody" role="img">
    ${Array.from({length:7},(_,i)=>`<path d="M${i*60} 0v128" class="${i%3?'beat':'bar'}"/>`).join('')}
    ${take.events.map(({pitch,start,end,part})=>`<rect class="${part}" x="${start*5}" width="${(end-start)*5}" y="${(112-103*(pitch-low)/span).toFixed(2)}" height="7" rx="2"><title>${pitchName(pitch)} at frame ${start}</title></rect>`).join('')}
    <line class="cursor" x1="0" x2="0" y1="0" y2="128"/>
  </svg>`;
}

export function sketchesPage(project,job,canPin,panels=[]) {
  const base=projectPath(project.id);
  const path=base+'/content/score/'+job.id;
  const score=scoreSketch(job.params);
  const notes=[...score.A.events,...score.B.events].map(n=>n.pitch);
  function panel(side) {
    const take=score[side];
    const file=path+'/'+side;
    const label=instruments[take.instrument].title;
    return `<section class="sc-take" aria-label="Take ${side}">
      <h2><span>${side}</span> ${label}</h2>
      ${pianoRoll(take,Math.min(...notes),Math.max(...notes))}
      <p class="sc-pitches">${melodyText(take)}</p>
      <audio controls aria-label="Play ${side}" preload="metadata" src="${file}.wav"></audio>
      <div class="sc-files"><a download href="${file}.wav">WAV ${side}</a>
        <a download href="${file}.mid">MIDI ${side}</a>
        ${canPin?`<form method="post" action="${path}/library">
          <input type="hidden" name="stamp" value="${job.stamp}">
          <input type="hidden" name="side" value="${side}">
          <button class="quiet" type="submit">Pin ${side} to Library</button>
        </form>`:''}</div>
    </section>`;
  }
  return layout('Listen to the score',`<article class="sc-room">
    <div class="hero"><a class="back" href="${base}/content/score">← Score Composer</a>
      <h1>${e(score.change)}</h1><p>${e(score.question)}</p></div>
    <div class="sc-listen">
      <div class="sc-phrase"><span>${e(score.key)} · 120 bpm · 3 seconds</span>
        <span>Melody <b>■</b> Low strings <i>■</i></span></div>
      <div class="sc-versions">${panel('A')}${panel('B')}</div>
      <div class="sc-next">
        <div><h2>Hear it in The Second Bell</h2>
        <p>The film waits for the second bell. In play, the music waits for your turn. Try both, then switch it off.</p></div>
        <a class="action" href="${path}/scene">Try the score</a>
      </div>
      ${panels.length?`<details class="sc-panels"><summary>Try this score with storyboard cameras</summary>
        <p>Choose a recent pair from the Storyboard Artist. Both cameras use Mina and the harbor. You can hear this score while you compare the framing and take one version into Blender and Godot.</p>
        <ol class="sc-history">${panels.map(row=>`<li><a href="${base}/team/storyboard-artist/${row.id}/camera?score=${job.id}">${e(row.title)}</a>
          <small>${e(row.created_at.slice(0,16).replace('T',' '))} UTC</small></li>`).join('')}</ol>
      </details>`:''}
      <details><summary>Direction and export notes</summary>
        <p>${e(job.brief)}</p>
        ${job.source?`<p><a href="${base}/missions/${e(job.source.handoff)}">${e(job.source.text.author)} · Original handoff</a></p>`:''}
        <p>${canPin?'Pin the WAV to use it as music in a film cut. ':''}WAV keeps the synthesized sound. MIDI keeps editable notes, timing and instrument suggestions. Your instruments may sound different.</p>
        <p>The rehearsal uses a separate example. To score your own scene, line up the first note with a film cue or play it from a gameplay event.</p>
        <a href="${base}/missions/${e(job.id)}">View score mission</a>
      </details>
    </div>
    <script type="module" src="/score-player.js"></script>
  </article>`,'studio');
}
