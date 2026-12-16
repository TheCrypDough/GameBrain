import { marketingChannels } from './marketing-store.mjs';
import { kitTeam } from './kit-conversation.mjs';
import { StudioError } from './studio-fields.mjs';
import { e, layout } from './studio-pages.mjs';
import { teaserOptions } from './teaser-advice.mjs';

export async function prepareTeaserKit(store, info, fields, pin, libraryFiles) {
  const { projectId, revisionId } = info.render.playableTeaser;
  if (!info.stage) throw new StudioError('Check availability of this revision first.', 409);
  if (fields.intent === 'pin') {
    await pin();
    return;
  }
  if (fields.intent === 'copy') {
    if (!info.copy.some(item => item.id === fields.copyId)) throw new StudioError('Choose copy written for this clip.', 409);
    store.marketing.approveCopy(projectId, fields.copyId, fields.version);
    return;
  }
  if (!libraryFiles || !info.media || fields.mediaId !== info.media.id) throw new StudioError('Review this teaser in Library.', 409);
  await libraryFiles.verify(store.marketing.mediaForApproval(projectId, fields.mediaId));
  if (fields.intent === 'approve') store.marketing.approveMedia(projectId, fields.mediaId);
  else if (fields.intent === 'save') return store.teaserKits.save(projectId, revisionId, info.render.id, fields);
  else throw new StudioError('Choose a teaser kit action.');
}

const time = plan => plan.startMs / 1000 + '–' + plan.endMs / 1000 + ' s';

function decision(room, render, review) {
  if (!review) return '';
  const { snapshot, a, b } = review.teaserReview;
  const proposed = teaserOptions(snapshot)[review.tasks[0].teaser_edit];
  const original = snapshot[snapshot.startingCut];
  const plan = render.playableTeaser;
  const sameTime = plan.startMs === proposed.startMs && plan.endMs === proposed.endMs;
  const sameFrame = render.format === original.format && plan.framing === original.framing &&
    (plan.framing !== 'fill' || original.focus === plan.focus);
  return `<div class="teaser-decision" id="timing"><strong>Why this cut?</strong>
    <p>${snapshot.startingCut.toUpperCase()} · ${time(original)} → Producer · ${time(proposed)}</p>
    <p>${e(proposed.test)}</p>
    <p>${sameTime ? 'You kept the suggested timing.' : 'You adjusted the timing to ' + time(plan) + '.'}
      ${sameFrame ? '' : 'You changed the framing.'}</p>
    <p>Audience lead · ${e(review.tasks[1].answer)}</p>
    <a href="${room}/compare/${a}/${b}?review=${review.id}">Replay the private review</a>
  </div>`;
}

function press(info, marketing) {
  const { media, stage } = info;
  if (!stage) return '<p>This revision is unavailable for export. Check its release status.</p>';
  if (!media?.pinned) return `<form method="post">
    <button class="quiet" name="intent" value="pin">Pin this clip for press review</button></form>`;
  return `<p class="meta">Press credit and label · ${[media.title, media.label, media.credit, media.rights, media.source].filter(Boolean).map(e).join(' · ')}</p>
    <div class="row">
    ${media.approved_at ? '<strong class="cue-change">Video approved</strong>' : `<form method="post">
      <input type="hidden" name="mediaId" value="${media.id}">
      <button class="action" name="intent" value="approve">Approve this video</button></form>`}
    <a href="${marketing}#media-${media.id}">Press asset</a></div>`;
}

function wording(item, info, marketing) {
  const { media, stage } = info;
  const canSave = stage && item.approved_at && media?.approved_at && media.pinned;
  return `<article class="teaser-wording">
    <p class="eyebrow">${e(marketingChannels[item.channel])} · v${item.version} · ${item.approved_at ? 'Approved' : 'Draft'}</p>
    <h3>${e(item.title)}</h3><p class="prose">${e(item.copy)}</p>
    <div class="row">
      ${canSave || stage && !item.approved_at ? `<form method="post">
        <input type="hidden" name="copyId" value="${item.id}">
        <input type="hidden" name="version" value="${item.version}">
        ${canSave ? `<input type="hidden" name="mediaId" value="${media.id}">
          <input type="hidden" name="target" value="${stage}">
          <button class="action" name="intent" value="save">Save kit with this copy</button>` :
          '<button class="quiet" name="intent" value="copy">Approve these words</button>'}
      </form>` : ''}
      <a href="${marketing}#asset-${item.id}">${item.approved_at ? 'Review copy' : 'Edit in Marketing'}</a>
    </div>
  </article>`;
}

export function teamCheck({ base, kit, step, scope, discussion, discussions }) {
  const next = step?.stage === 'placement' && kit.release_id ? base + '/marketing/launch/kit/' + kit.id : step?.href;
  const earlier = discussions.filter(item => item.id !== step?.missionId);
  const history = earlier.length ? `<details><summary>Earlier discussions · ${earlier.length}</summary>
    ${earlier.map(item => `<p><a href="${base}/missions/${item.id}">${e(item.why)}</a>
      · ${item.handoffs} of ${item.assignments} handoffs</p>`).join('')}</details>` : '';
  if (!step) return `<div id="team-check">${history}</div>`;
  const { review, screening, retest, scene } = step.kit;
  const last = discussion?.tasks.at(-1);
  const check = () => {
    if (discussion) return `${discussion.complete ? `<div class="teaser-decision">
        <strong>Project Lead</strong><p class="prose">${e(last.answer)}</p>
        <a href="${base}/canvas?respond=${last.id}#lc-chat">Report what I noticed</a>
      </div>` : ''}
      <a class="quiet" href="${base}/missions/${discussion.id}">${discussion.complete ? 'Read every handoff' :
        discussion.state === 'draft' ? 'Review mission draft' : 'Open team discussion'}</a>`;
    if (!scope) return `<p><a href="${base}/missions?agents=1#scope">Configure local specialists and allow Plan</a> to ask your team.</p>`;
    return `<form action="${base}/conversation/release-check" method="post">
      <input type="hidden" name="revisionId" value="${step.revisionId}">
      <input type="hidden" name="kitId" value="${kit.id}">
      <input type="hidden" name="scopeId" value="${scope.id}">
      <input type="hidden" name="key" value="${step.key}">
      <p>The Project Lead will ask ${kitTeam(step.kind).slice(1, -1).map(e).join(', then ')} what to check first.</p>
      <button class="quiet">${scope.mode === 'yolo' ? 'Ask the team now' : 'Draft a team check'}</button>
      <p class="meta">Text only. The team gets the approved words, timing and release status. You test and decide what to share.</p>
    </form>`;
  };
  return `<section id="team-check" class="kit-team">
    <h2>Before you share</h2>
    <p class="meta">${e(scene)} · Review ${e(review)}${step.kind === 'branching' ? ' · Screening ' + e(screening) : ''}
      ${retest === 'unrecorded' ? '' : ' · Retest ' + e(retest)}</p>
    <p>${e(step.why)}</p>
    <div class="row"><a href="${e(next)}">${e(step.label)}</a>
      <a href="${base}/canvas?revision=${step.revisionId}#lc-chat">Open team chat</a></div>
    ${check()}${history}
  </section>`;
}

function savedPanel(path, kit, team, base) {
  return `<section class="panel">
    <p class="eyebrow">${kit.release_id ? 'Release' : 'Prelaunch'} · ${e(marketingChannels[kit.channel])}</p>
    <h2>${e(kit.title)}</h2><p class="prose">${e(kit.copy)}</p>
    ${kit.available ? `<a class="action" href="${path}?saved=${kit.id}&amp;download=1">Download teaser kit ZIP</a>
        <p>One MP4, one text file and a manifest. Your team discussion and viewer notes stay in Studio.</p>
        <p><a href="${base}/revisions/${kit.revision_id}/rehearsal?kit=${kit.id}">Rehearse this release</a></p>` :
      '<p class="cue-change">Export stopped. The release or an approval changed. This saved pairing stays here for reference.</p>'}
    <details><summary>ZIP filename</summary><code class="preview-hash">gamebrain-teaser-${kit.id}.zip</code></details>
    <a href="${path}">Review another pairing</a>
    ${team}
  </section>`;
}

export function teaserKitPage(props) {
  const { base, room, path, revision, project, info, kit, history, review } = props;
  const { render, copy } = info;
  const plan = render.playableTeaser;
  const marketing = base + '/marketing?revision=' + plan.revisionId;
  const source = room + '#teaser-' + render.id;
  return layout('Teaser kit', `<div class="teaser-room teaser-kit">
    <div class="row"><a href="${source}">← Teaser room</a>${review ? '<a href="#timing">Why this cut?</a>' : ''}
      <a href="${marketing}${history.length ? '#teaser-kits' : ''}">Marketing</a></div>
    <h1>${kit ? 'Saved teaser kit' : 'Build a teaser kit'}</h1>
    <p>${e(project.title)} · ${e(project.creator)} · ${e(revision)}</p>
    <div class="detail-grid feedback${kit ? ' saved-teaser' : ''}">
      <section class="panel">
        <div class="row"><h2>${e(render.title)}</h2>
          <span class="meta">${time(plan)} · ${render.width} × ${render.height}</span></div>
        <video class="review-video" controls playsinline preload="metadata" aria-label="Selected teaser"
          src="${base}/content/renders/${render.id}/preview"></video>
        ${kit ? '' : press(info, marketing) + decision(room, render, review)}
        ${kit ? '' : fingerprint(render)}
      </section>
      ${kit ? savedPanel(path, kit, teamCheck(props), base) : `<section class="panel">
        <h2>Choose one message</h2>
        <p>Approve the clip and words separately. Approval also includes them in the full revision kit.
          Saving this smaller kit keeps only your selected pair. Nothing posts automatically.</p>
        <p class="meta">The ZIP includes project, creator, revision and clip names${info.stage && info.stage !== 'prelaunch' ? ', plus release links' : ''}.</p>
        ${copy.length ? copy.map(item => wording(item, info, marketing)).join('') :
          `<p>Ask the launch team for a pitch using one detail people can see or hear in this cut.</p>
          <a class="action" href="${source}">Pitch this teaser</a>`}
      </section>`}
      ${kit ? `<section class="panel">${decision(room, render, review)}${fingerprint(render)}</section>` : ''}
    </div>
    ${!kit && history.length ? `<section class="panel feedback"><h2>Saved pairings</h2>${history.map(item =>
      `<p><a href="${path}?saved=${item.id}">${e(item.title)} · ${e(marketingChannels[item.channel])} · ${item.id.slice(0, 8)}</a></p>`).join('')}</section>` : ''}
  </div>`, 'studio');
}

function fingerprint(render) {
  return `<details><summary>Video fingerprint</summary><code class="preview-hash">${render.preview.sha256}</code></details>`;
}
