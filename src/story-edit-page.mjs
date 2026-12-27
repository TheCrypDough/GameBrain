import { randomUUID } from 'node:crypto';
import { e, layout, projectPath } from './studio-pages.mjs';

export function originNote(base,origin) {
  if (!origin) return '';
  return `<p class="story-origin">From a continuity check · ${origin.changed?'You edited the proposal':'Writer’s proposed line'}
    · <a href="${base}/missions/${e(origin.mission_id)}#continuity">Compare with the original</a></p>`;
}

export function savedPath(base,result) {
  if (result.revision_id) return base+'/canvas?revision='+result.revision_id;
  return base+'/content/storyboards/'+result.storyboard_id+'/'+result.version+(result.shot?'#shot-'+result.shot:'');
}

export function continueStory(base,missionId,destination) {
  if (!destination) return '';
  if (destination.reason) return `<p>${e(destination.reason)}</p>`;
  const {saved,kind}=destination;
  if (saved) {
    return `${saved.changed?`<h3>Your saved line</h3><p class="prose">${e(saved.saved_line)}</p>
      <p>The review below compares the original and the writer’s proposal.</p>`:''}
      <p>${saved.changed?'Saved with your edits':'Saved as proposed'} ·
      <a href="${e(savedPath(base,saved))}">${saved.revision_id?'Play the private copy':'Open storyboard v'+saved.version}</a></p>`;
  }
  return `<a class="action" href="${base}/missions/${e(missionId)}/story-change">${kind==='play'?'Try this in the game':'Try this in the shot'}</a>`;
}

export function storyEditPage(project,missionId,plan) {
  const base=projectPath(project.id);
  const link=base+'/missions/'+e(missionId);
  const {check,draft,caption,space,kind,original,token,review}=plan;
  const game=kind==='play';
  const [,id,v,shot]=check.place.key.split('/');
  const source=game?`${base}/revisions/${e(id)}/story`:`${base}/content/storyboards/${e(id)}/${e(v)}#shot-${e(shot)}`;
  const open=Object.entries(review).filter(([,note])=>note.proposed.verdict!=='fits');
  const other=check.scene.split('\n');
  const n=Number(draft.line.slice(1));
  const [before,after]=[other.slice(0,n-1),other.slice(n)].map(rows=>rows.join('\n'));
  const label=game?'Save a playable copy':'Save a new storyboard version';
  const excess=draft.replacement.length-space;
  return layout('Review one line',`<div class="story-bible story-transfer">
    <div class="book-head"><div><a class="back" href="${link}#continuity">← Continuity check</a>
      <h1>Review one line</h1><p>${e(project.title)} · ${e(caption)}</p>
      <a href="${source}">Open original · ${e(check.place.label)}</a></div></div>
    <div class="detail-grid studio-grid"><section>
      ${check.game?.action?`<p>Player choice · <strong>${e(check.game.action)}</strong></p>`:''}
      <h2>Original · Line ${n}</h2><p class="prose">${e(original)}</p>
      <h2>${game?'Game Writer':'Screenwriter'}</h2><p class="prose">${e(draft.replacement)}</p>
      ${open.length?`<h3>Check before saving</h3><ul>${open.map(([key])=>`<li><a href="${link}#reading-${key}">${e(check.facts[Number(key.slice(1))-1].title)}</a></li>`).join('')}</ul>
        <p>These questions concern the writer’s line. The reviewer has not read any changes you make here.</p>`:
      '<p>The crew compared the two drafts. Any further changes are yours to review.</p>'}
      <p>${game?'Only this field changes. The copy keeps every choice, sound and outcome path. It needs its own playtest.':'Only the framing and action text changes. The shot order, timing, media and sound notes stay in place. No new footage is rendered.'}</p>
    </section>
    <form method="post" action="${link}/story-change" class="panel" data-story-transfer>
      <input type="hidden" name="token" value="${e(token)}">
      <h2>New version</h2>
      ${before?`<p class="prose">${e(before)}</p>`:''}
      <label>Your line<textarea name="line" rows="5" required maxlength="${space}" aria-describedby="space">${e(draft.replacement)}</textarea></label>
      <p id="space" class="muted" role="status">${excess>0?`Shorten by ${excess} characters.`:`Up to ${space} characters. Keep this on one line.`}</p>
      ${after?`<p class="prose">${e(after)}</p>`:''}
      ${game?`<label>New revision name<input name="label" value="Story edit · ${randomUUID().slice(0,8)}" required maxlength="80"></label>`:''}
      <p>This saves a private copy. The original, story bible and releases stay as they are.</p>
      <div class="row"><button class="action">${label}</button><a href="${link}#continuity">Cancel</a></div>
    </form></div>
    <script src="/story-bible.js" defer></script></div>`,'studio');
}
