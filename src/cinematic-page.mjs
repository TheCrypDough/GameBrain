import { randomUUID } from 'node:crypto';
import { e, layout, projectPath } from './studio-pages.mjs';
import { maxCues } from './game-cinematics.mjs';

function eventRow({ source, clips }, cue, index = 0) {
  const move = source.events.has('move') && cue?.event.match(/^move-(\d+)$/u);
  const when = move ? 'move' : cue?.event;
  const missing = cue && !clips.some(clip => clip.version_id === cue.versionId);
  return `<fieldset class="environment-keyframes">
    <legend>Event <span data-number>${index + 1}</span></legend>
    <label>When to play<select name="when${index}" data-key="when">${[...source.events].map(([id, title]) =>
      `<option value="${e(id)}"${when === id ? ' selected' : ''}>${e(title)}</option>`).join('')}</select></label>
    ${source.events.has('move') ? `<label>Move number<input type="number" name="move${index}" data-key="move"
      value="${move ? move[1] : index + 1}" min="1" max="999999" required></label>` : ''}
    ${source.kind === 'custom' ? `<label>Event name in your game<input name="event${index}" data-key="event"
      placeholder="gate.open" maxlength="64" required value="${e(cue?.event ?? '')}"></label>` : ''}
    <label>Video version<select name="clip${index}" data-key="clip" required>
      <option value="">${missing ? 'No longer pinned · choose a replacement' : 'Choose a pinned video'}</option>
      ${clips.map(clip => `<option value="${e(clip.version_id)}" data-src="/studio/library/assets/${e(clip.asset_id)}/versions/${e(clip.version_id)}/preview"
        data-rights="${e([clip.rights, clip.credit].filter(Boolean).join(' · ') || 'No rights or credit recorded')}"
        ${cue?.versionId === clip.version_id ? 'selected' : ''}>${e(clip.title)} · ${e(clip.label)} · ${e(clip.version_id.slice(0, 7))}</option>`).join('')}
    </select></label>
    <div data-preview hidden><video class="review-video" controls playsinline preload="none" aria-label="Preview selected video"></video>
      <p class="meta" data-credit-line></p></div>
    <button type="button" class="quiet" data-remove hidden>Remove event</button>
  </fieldset>`;
}

function team(base, { previous, current, scope }) {
  if (!previous) return '';
  return `<section class="panel" id="return-to-play" tabindex="-1"><h2>Plan the return to play</h2>
    <p>Discuss a saved event in <strong>${e(current.label)}</strong>. The Cinematics &amp; Editorial Lead hands off to the Editor, Sound Effects Designer and Playability Specialist. The Main Studio Agent compares a visual landmark with a sound cue that also works on mute.</p>
    ${scope ? `<form method="post">
      <input type="hidden" name="intent" value="team"><input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <label>Saved event<select name="transition">${previous.cues.map(cue => `<option>${e(cue.event)}</option>`).join('')}</select></label>
      <label>Ask the team<textarea name="question" rows="4" maxlength="600" required>How can the cut and sound tell me what to do next? Teach me how to check that skipping works just as well.</textarea></label>
      <p class="meta">The team gets the saved event and your question. Describe what you saw or heard. The video and unsaved edits stay here.</p>
      <button>${scope.mode === 'yolo' ? 'Run local team discussion' : 'Draft team discussion'}</button>
    </form>` : `<p><a href="${base}/missions?agents=1#scope">Set up local planning</a> for specialist conversations and the Main Studio Agent.</p>`}
  </section>`;
}

function coaching(kind) {
  if (kind === 'custom') return `<h2>Connect a browser export</h2>
    <p>Choose a name that the game calls exactly, including case. In the game’s async event handler, pause gameplay and sound, then call</p>
    <p><code>await window.GameBrainCinematics?.play('gate.open')</code></p>
    <p>Resume after the promise settles, including a skip or playback error. Check the export allows local scripts, styling and video. A name alone cannot trigger a clip.</p>`;
  return `<h2>Try the handoff twice</h2>
    <p>${kind === 'three' ? 'Count accepted inputs. If a move ends the game, the win or loss event takes priority.' :
      kind === 'story' ? 'A correct decision moves the story forward. The last decision triggers a win. Losing the final chance triggers a loss.' :
      'Count each press of the action button starting at one. Restart resets the count.'}</p>
    <p>Let the scene finish. What tells you where to look or what to press? Restart, skip the same scene and try that action again. Both paths should land on the same game state.</p>`;
}

export function cinematicPage(project, settings) {
  const { currentId, current, previous, revisionId, source, clips, label } = settings;
  const base = projectPath(project.id);
  return layout('Game cinematics', `<div class="hero">
    <a class="back" href="${base}/canvas?revision=${currentId}">← ${e(project.title)} · ${e(current.label)}</a>
    <h1>Game cinematics</h1><p>Play a scene when something changes in the game. Save a new revision and try it on Canvas.</p>
    </div><div class="detail-grid studio-grid game-cinematics">
    <section class="panel"><h2>Choose the moment</h2>
      <p>Game source · <a href="${base}/canvas?revision=${revisionId}">${e(label)}</a></p>
      ${clips.length ? `<form method="post" data-cinematics data-limit="${maxCues}">
        <input type="hidden" name="fingerprint" value="${source.fingerprint}">
        <div data-events>${(previous?.cues ?? [null]).map((cue, index) => eventRow(settings, cue, index)).join('')}</div>
        <template>${eventRow(settings)}</template>
        <button type="button" class="quiet" data-add hidden>Add event</button>
        <label>New revision name<input name="label" maxlength="80" required placeholder="First crossing · cut 1"></label>
        <p>The video travels with the game in downloads and releases. Check your rights and credits before sharing.</p>
        <button>Save and play</button>
      </form>` : `<p>Pin an MP4 or WebM to this game to choose your first event.</p>`}
      <p><a href="/studio/library">Open Library</a> to pin a finished clip, including a render exported from Director.</p>
    </section><div>${team(base, settings)}<section class="panel">${coaching(source.kind)}</section></div>
    </div><script src="/cinematic-editor.js" defer></script>`, 'studio');
}
