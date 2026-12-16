import { e, layout, projectPath, captionTrack, listingActions, releaseStep } from './studio-pages.mjs';
import { marketingChannels } from './marketing-store.mjs';
import { teamCheck } from './teaser-kit-page.mjs';
import { rehearsalTeam } from './kit-conversation.mjs';
import { isPrivateIOSPackage } from './revision-package.mjs';
import { buildMoments, filmMoment, momentPath, sceneToken } from './scene-teaser.mjs';
import { verifyCaptions } from './captions.mjs';
import { StudioError } from './studio-fields.mjs';

// Rehearse the saved selection. Never substitute the latest build, another
// campaign's copy, or the main destination alone if a saved target was lost.
export function rehearsalSource(store, projectId, revisionId, kitId) {
  const revision = store.revision(projectId, revisionId);
  if (isPrivateIOSPackage(JSON.parse(revision.build_evidence))) {
    throw new StudioError('Use an App Store Connect revision to rehearse distribution.', 409);
  }
  const draft = store.listingDraft(projectId, revisionId);
  const listing = store.listingPreview(projectId, revisionId, draft?.targets);
  if (listing.held) throw new StudioError('This revision is on moderation hold.', 409);
  if (draft && listing.reviewKey !== draft.reviewKey) {
    throw new StudioError('The listing changed. Review and save the updated draft before rehearsing.', 409);
  }
  if (listing.cover && !listing.cover.ready) throw new StudioError('Recheck the cover in the listing before rehearsing.', 409);
  const kits = store.teaserKits.list(projectId, revisionId);
  const kit = kits.find(item => item.id === kitId);
  if (kitId !== null && !kit) throw new StudioError('Choose a saved teaser kit for this revision.', 409);
  const clip = kit && store.teaserKits.export(projectId, revisionId, kit.render_id, kit.id).versions[0];
  return { variant: { id: revisionId, label: revision.label }, listing, draft, kits, kit, clip };
}

// Only read local assets here. Storefront verification belongs to publication.
export async function rehearsalMedia({ store, webBuilds, libraryFiles, reviewMedia }, projectId, selected) {
  const { variant: { id }, listing, kit, clip } = selected;
  const cover = listing.cover && store.releaseCovers.forPublication(id);
  if (cover) {
    if (!libraryFiles) throw new StudioError('Restore the Library to preview this cover.', 409);
    await libraryFiles.readImage(cover);
  }
  if (clip) await libraryFiles.verify(clip);
  const build = store.revisionWebBuild(projectId, id, { optional: true })?.build;
  const video = store.hostedPreview(projectId, id);
  let moments = new Map();
  if (build) {
    if (!webBuilds) throw new StudioError('Restore the saved build before rehearsing.', 409);
    await webBuilds.verify(build);
    if (reviewMedia) moments = await buildMoments(build, webBuilds);
  }
  if (video) {
    if (!reviewMedia) throw new StudioError('Restore the hosted video before rehearsing.', 409);
    await reviewMedia.verify(video.media);
    if (video.captions) verifyCaptions(video.captions);
  }
  if (video || kit?.moment === 'cut') {
    const preview = store.revisionPreview(projectId, id);
    if (!video && reviewMedia) await reviewMedia.verify(preview.media);
    moments.set('cut', filmMoment(preview.media));
  }
  if (kit) {
    const current = moments.get(kit.moment);
    const saved = store.content.render(projectId, kit.render_id).playableTeaser.source;
    if (!reviewMedia || !current || sceneToken(id, current) !== sceneToken(id, saved)) {
      throw new StudioError('Restore the exact scene used for the saved teaser.', 409);
    }
  }
  return { build, video: !build && video, moments };
}

const prompts = {
  game: 'Try the first move. Can you do what the listing promises?',
  branching: 'Try a choice, then wait on a second pass. Does the invitation give away an ending?',
  film: 'Watch the opening with sound, then mute it. Does the first shot deliver what you expected?',
  other: 'Try the main destination on its intended device. Can you get started from the listing alone?'
};

function kitPicker(path, kits, kit, comparisonId) {
  if (!kits.length) return '';
  return `<form class="rehearse-pick" method="get" action="${path}">
    ${comparisonId ? `<input type="hidden" name="comparison" value="${e(comparisonId)}">` : ''}
    <label>Saved teaser kit<select name="kit" required>
      <option value="">Choose a clip and message</option>
      ${kits.map(item => `<option value="${item.id}"${item.id === kit?.id ? ' selected' : ''}>
        ${e(item.clip)} · ${e(marketingChannels[item.channel])} · ${e(item.id.slice(0, 8))} · ${item.release_id ? 'Release' : 'Prelaunch'}</option>`).join('')}
    </select></label><button class="quiet">Use this kit</button>
  </form>`;
}

function experience(target, src, video, kind, anchor) {
  if (!src && !video) return '';
  const mark = !src && anchor?.source === 'preview' && Number.isInteger(anchor.ms) ? anchor.ms / 1000 : null;
  const label = !src ? (mark === null ? 'Watch the full cut here' : 'Open cut at ' + mark.toFixed(3) + ' s')
    : anchor?.route ? 'Open the playable film' : kind === 'branching' ? 'Try the choices here' : 'Try the game here';
  return `<section class="rehearse-play" aria-label="Try this version">
    <button type="button" class="quiet" hidden data-start>${label}</button>
    ${mark === null ? '' : `<button class="quiet" type="button" hidden data-return-mark="${mark}">Return to ${mark.toFixed(3)} s</button>`}
    ${anchor ? '<a class="rehearse-jump" data-skip-player href="#check-replies" hidden>Team replies ↓</a>' : ''}
    <template>${src ? `<iframe class="web-player" title="Private release player" src="${e(src)}" sandbox="allow-scripts allow-pointer-lock"
      allow="fullscreen *; gamepad *" allowfullscreen referrerpolicy="no-referrer"></iframe>`
      : `<video class="review-video" aria-label="Full cut" controls playsinline preload="metadata" src="${target}/preview/media">
          ${captionTrack(video.captions, target + '/preview/captions')}</video>`}</template>
    <div data-player></div>
  </section>`;
}

function sourcePlayer(base, id, kit, scene, video) {
  const start = scene.startMs / 1000;
  const lead = Math.max(0, scene.startMs - 1000) / 1000;
  return `<section class="panel" aria-label="Original moment" id="original-moment">
    <p class="eyebrow">02 · Original moment</p>
    <p class="meta">${e(scene.scene)} · ${start}–${scene.endMs / 1000} seconds</p>
    <video class="review-video" controls playsinline preload="metadata" aria-label="Uncut scene"
      src="${momentPath(base, id, kit.moment)}/media#t=${lead}">${video ? captionTrack(video.captions,
        base + '/revisions/' + id + '/preview/captions') : ''}</video>
    <div class="row">
      ${start ? `<button class="action" hidden type="button" data-cue="${lead}">Play from ${lead} s</button>` : ''}
      <button class="quiet" hidden type="button" data-cue="${start}">Start at the cut · ${start} s</button>
    </div>
    <p role="status"></p>
    <p>${start ? 'Listen to what comes just before the teaser. Does the first beat still make sense on its own?' :
      'The teaser starts with this scene. Check what happens after the teaser ends.'}</p>
    <a href="#audience-listing">Try the full release ↓</a>
  </section>`;
}

export function rehearsalDiscussion(base, { step, scope, discussion }) {
  const { comparisonId, test } = step.rehearsal;
  const last = discussion?.tasks.at(-1);
  const path = discussion && base + '/missions/' + discussion.id;
  const members = rehearsalTeam(test).map(name => name === 'Main studio agent' ? 'Main Studio Agent' : name);
  if (discussion?.complete) {
    return `<div class="rehearse-choice"><strong>Main Studio Agent</strong>
      <p class="prose">${e(last.answer)}</p>
      <a class="action" target="_blank" rel="noopener" href="${base}/canvas?respond=${e(last.id)}#lc-chat">Report what I noticed ↗</a>
      <details><summary>Team handoffs</summary>
        ${discussion.tasks.slice(0, -1).map(task => `<p><strong>${e(task.specialist)}</strong><br>${e(task.answer)}</p>`).join('')}
        <a target="_blank" rel="noopener" href="${path}">Open mission ↗</a>
      </details></div>`;
  }
  if (discussion) {
    const done = discussion.tasks.filter(task => task.run_state === 'completed').length;
    const draft = discussion.state === 'draft';
    return `<p role="status" data-waiting>${draft ? 'Awaiting approval' : e(discussion.state) + ' · ' + done + '/' + members.length + ' replies'} · ${e(members[done])}</p>
      <a class="quiet" target="_blank" rel="noopener" href="${path}">${draft ? 'Review draft' : 'Open mission'} ↗</a>`;
  }
  if (!scope) return `<a href="${base}/missions?agents=1#scope">Enable local planning to ask the team</a>`;
  return `<form method="post" action="${base}/conversation/release-check" target="_blank" rel="noopener">
      ${Object.entries({ revisionId: step.revisionId, comparisonId, scopeId: scope.id, key: step.key,
        ...(step.kit && { kitId: step.kitId }) }).map(([name, value]) =>
          `<input type="hidden" name="${name}" value="${e(value)}">`).join('')}
      <p class="meta">${members.map(e).join(' → ')}</p>
      <button class="action">${scope.mode === 'yolo' ? 'Run team check' : 'Draft a team check'} ↗</button>
      <p class="meta">The team gets the test, timing, path and release status${step.kit ? ', plus the selected teaser’s approved words and timing' : ''}. Your observations stay private.</p>
    </form>`;
}

function testPanel(base, context, player) {
  const { step } = context;
  const { anchor, test } = step.rehearsal;
  const cue = anchor.source === 'preview' && Number.isInteger(anchor.ms);
  return `<section class="rehearse-test" aria-label="Rehearse the team test" id="team-advice">
    <div>
      <p class="eyebrow">${e(test.author)} · ${e(test.moment)}</p>
      <p class="prose">${e(test.instructions)}</p>
      ${cue ? '' : `<p class="meta">${e(test.repeat)}</p>`}
      ${player || `<a href="${base}/canvas?revision=${step.revisionId}&amp;view=${e(anchor.clipId ?? anchor.source)}">Open this version on Canvas</a>`}
    </div>
    <div id="check-replies" tabindex="-1"><h2>Does the invitation fit?</h2>
      <a href="#audience-listing">Read the listing ↓</a>
      <div data-meeting="${e(step.key)}" data-scope="${e(context.scope?.id ?? '')}">${rehearsalDiscussion(base, context)}</div>
      <p role="status" data-meeting-status></p>
    </div>
  </section>`;
}

export function releaseRehearsalPage({ projectId, variant, listing, draft, kits, kit, step, scope, discussion, discussions,
  src, video, moments }) {
  const base = projectPath(projectId);
  const id = variant.id;
  const target = base + '/revisions/' + id;
  const path = target + '/rehearsal';
  const campaign = base + '/marketing?revision=' + id;
  const preview = target + '/listing-preview' + (draft ? '?savedDraft=yes' : '');
  const { entry } = listing;
  const { about, destinations, primary } = listingActions(projectId, id, listing);
  const stage = draft ? 'Saved draft' : listing.isCurrent ? 'Current listing' : 'Listing preview';
  const scene = step.kit;
  const comparisonId = step.rehearsal?.comparisonId;
  const picker = kitPicker(path, kits, kit, comparisonId);
  const player = experience(target, src, video, step.kind, step.rehearsal?.anchor);
  const status = listing.decision === 'changes' ? 'Changes requested' :
    listing.decision === 'accepted' ? 'Revision accepted' : 'Awaiting review';
  return layout('Release rehearsal', `<div class="rehearsal">
    <nav class="row" aria-label="Release rehearsal">
      ${comparisonId ? `<a href="${base}/comparisons/${e(comparisonId)}#next-revision">← Comparison</a>` :
        `<a href="${base}#revision-${id}">← Revision evidence</a>`}
      <a href="${preview}">Review listing</a>
      <a href="${campaign}">Marketing</a>
    </nav>
    <p class="eyebrow">Private release rehearsal · ${e(id.slice(0, 8))}</p>
    <div class="rehearse-heading"><h1>${e(variant.label)}</h1>
      ${comparisonId ? '' : `<a href="#team-advice">${discussion?.complete ? 'Read team advice' : 'Check with the team'} ↓</a>`}</div>
    ${comparisonId ? testPanel(base, { step, scope, discussion }, player) : `<p class="rehearse-prompt">${prompts[step.kind] ?? prompts.other}</p>`}
    <div class="detail-grid">
      <section class="panel" aria-label="Promotion">
        <p class="eyebrow">01 · ${scene ? 'Approved teaser' : 'Promotion'}</p>
        ${scene ? `<p class="meta">${scene.phase === 'prelaunch' ? 'Prelaunch' : 'Release'} · ${e(marketingChannels[scene.channel])} · Kit ${kit.id.slice(0, 8)}</p>
          <video class="review-video" controls playsinline preload="metadata" aria-label="Approved teaser"
            src="${path}/clip?kit=${kit.id}"></video>
          <a class="rehearse-jump" href="#original-moment">Compare with the original ↓</a>
          <h2>${e(scene.title)}</h2><p class="prose">${e(scene.copy)}</p>
          <a href="${e(step.kitPath)}">Review kit and export</a>
          ${kits.length > 1 ? `<details><summary>Change teaser kit</summary>${picker}</details>` : ''}`
          : `<h2>${kits.length ? 'Which invitation?' : 'What should draw people in?'}</h2>
          ${picker || '<p>No saved teaser kit for this version. You can still try the listing.</p>'}
          ${moments.size ? `<details${kits.length ? '' : ' open'}><summary>Make a teaser</summary>
            ${[...moments].map(([key, moment]) => `<p><a href="${momentPath(base, id, key)}">${e(moment.scene)}</a></p>`).join('')}</details>` : ''}
          <p><a href="${campaign}#launch-team">Brief the launch team</a></p>`}
      </section>
      ${scene ? sourcePlayer(base, id, kit, scene, video) : ''}
      <section class="panel" id="audience-listing" aria-label="Audience listing">
        <p class="eyebrow">${scene ? '03' : '02'} · ${stage}</p>
        <h2>${e(entry.title)}</h2><p class="meta">${e(entry.creator)} · ${e(entry.revision)}</p>
        ${about}
        ${primary ? '' : '<p>Add a destination before release.</p>'}
        ${comparisonId ? '<a href="#team-advice">Return to the test ↑</a>' : player}
        ${destinations}
      </section>
      <section class="panel" id="${comparisonId ? 'release-status' : 'team-advice'}" aria-label="Private team review">
        <p class="eyebrow">Studio only · ${status}</p>
        ${comparisonId ? `<h2>${e(step.label)}</h2><p>${e(step.why)}</p><a href="${e(step.href)}">${e(step.label)}</a>` :
          kit ? teamCheck({ base, kit, step, scope, discussion, discussions }) : `
          <h2>What to check next</h2>${releaseStep(base, step, scope)}
          ${!scope && !step.missionId ? `<a href="${base}/missions?agents=1#scope">Set up local planning for team advice</a>` : ''}`}
        <p class="meta">Rehearsing leaves publication and posting to you.${listing.target?.kind === 'store' || listing.targets.some(t => t.kind === 'store') ? ' Store links open the real storefront.' : ''}</p>
      </section>
    </div>
  </div><script src="/release-rehearsal.js" defer></script>`, 'studio');
}
