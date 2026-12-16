import { ffmpegSpecialist } from './film-runner.mjs';
import { browserReportLink, captionTrack, e, projectPath } from './studio-pages.mjs';

// Only a timeline render can use the screening shortcut. Trailers, temporary
// stand-ins and alternative edits have their own selection and review flows.
function cutRecipe(mission) {
  const task = mission.tasks.at(-1);
  if (mission.roundtable || mission.previewStatus || task?.agent_id !== ffmpegSpecialist.id || task.action !== 'render' ||
    (mission.tasks.length !== 1 && !mission.narratedCut)) return;
  const recipe = JSON.parse(task.input);
  if (recipe?.cutId && recipe.clips?.length && !recipe.promo && !recipe.playableTeaser &&
    !recipe.cueTrial && !recipe.comparisonVideo && !recipe.editRender && !recipe.animatic) return recipe;
}

export function finishedCut(store, mission) {
  if (!mission.complete || !cutRecipe(mission)) return;
  const id = mission.tasks.at(-1).delivery_id;
  const render = store.content.render(mission.project_id, id);
  if (render.mission_id === mission.id && render.id === id) return render;
}

function shotGuide(base, board, clips, plan) {
  let start = 0;
  const shots = clips.map((clip, i) => {
    const at = start;
    start += clip.end_ms - clip.start_ms;
    const shot = board.shots[i];
    // The timeline may have changed since the storyboard was turned into a cut.
    const same = shot?.video?.id === clip.version_id && shot.video.start === clip.start_ms && shot.video.end === clip.end_ms;
    return `<li><button type="button" class="quiet" data-review-at="${at}" hidden>${at ? 'Replay into' : 'Play from'} shot ${i + 1}</button>
      <strong>${(at / 1000).toFixed(2)} s · ${same ? e(shot.title) : 'Edited clip'}</strong>
      ${same ? `<br>${e(shot.picture)}${shot.notes ? `<br>${e(shot.notes)}` : ''}` : '<br>Check the timeline for this edit.'}</li>`;
  });
  return `<p class="production-cue"><strong>Storyboard v${board.version}</strong> · ${e(board.intent)}</p>
    ${plan ? `<a href="${base}/missions/${plan.id}">Original plan · ${e(plan.tasks[0].specialist)}</a>` : ''}
    <details><summary>Check the shot and sound cues</summary>
      <small>Listen just before each cut. Does the sound give away the next shot?</small>
      <ol>${shots.join('')}</ol>
    </details>`;
}

function filmReview(base, path, render, board, recipe, plan) {
  const media = base + '/content/renders/' + render.id;
  const label = render.title.slice(0, 68).replace(/[\uD800-\uDBFF]$/u, '').trim() + ' · ' + render.id.slice(0, 8);
  return `<video class="review-video" controls playsinline preload="metadata" aria-label="Private cut"
      src="${media}/preview">${captionTrack(render.captions, media + '/captions')}</video>
    ${board ? shotGuide(base, board, recipe.clips, plan) :
      '<p>Watch once for the action. Replay with your eyes closed. What does the sound tell you about the cut?</p>'}
    ${render.revision_id ? `<a class="action" href="${base}/canvas?revision=${e(render.revision_id)}">Watch on Canvas</a>` :
      `<form method="post" action="${path}/screening">
        <input type="hidden" name="renderId" value="${render.id}">
        <input type="hidden" name="sha256" value="${e(render.preview.sha256)}">
        <label>Revision name<input type="text" name="label" required maxlength="80" value="${e(label)}"></label>
        <button class="action">Save private screening</button>
        <small>Opens this cut on Canvas. It can play on Discover only after you accept and publish the revision.</small>
      </form>`}`;
}

function progress(mission, dispatch, game, reports) {
  const task = mission.tasks.find(t => t.run_state !== 'completed');
  if (mission.complete) {
    if (game && !mission.prototype.saved) return 'Open the reports to check the missing build.';
    if (reports.some(report => report.outcome === 'failed')) return 'A browser check failed. Replay the build and inspect the report.';
    if (reports.length && reports.every(report => report.outcome === 'passed')) return 'Browser checks passed. Try the move yourself.';
    return game ? 'Your private build is ready.' : 'Your private cut is ready.';
  }
  if (mission.stale) return 'Project permissions changed. Check the mission before continuing.';
  if (mission.state === 'draft') return 'Review the assignments before starting work.';
  if (!dispatch) return 'The host is holding new assignments.';
  if (mission.state === 'paused') return 'Paused. Work already sent can finish.';
  if (!task || task.last_error || (task.run_state && !['queued', 'sending', 'starting', 'running'].includes(task.run_state))) {
    return 'Check the specialist report before continuing.';
  }
}

export function productionReview(store, mission, dispatch, canWatch) {
  const game = mission.prototype;
  const recipe = !game && cutRecipe(mission);
  if ((!game && !recipe) || mission.previewStatus || mission.roundtable) return;
  const base = projectPath(mission.project_id);
  const path = base + '/missions/' + mission.id;
  // A repair can append another build and test while the original tab is open.
  // Use the same verified attempt as Repair history, even if a newer one regressed.
  const best = game && mission.prototypeRepair?.progress.best;
  const revision = best?.revisionId ?? game?.revisionId;
  const reports = best ? [best] : game?.saved && mission.complete ? mission.tasks
    .filter(task => task.browser_qa_outcome && task.delivery_id)
    .map(task => store.browserQaJobs.get(mission.project_id, task.delivery_id))
    .filter(report => report.revisionId === game.revisionId) : [];
  const status = progress(mission, dispatch, game, reports);
  const live = !status && mission.state === 'ready';
  const current = mission.tasks.find(t => t.run_state !== 'completed');
  const render = recipe && canWatch && finishedCut(store, mission);
  const board = render && recipe.storyboard && store.storyboards.get(mission.project_id, recipe.storyboard.id, recipe.storyboard.version);
  const plan = board?.sourcePlanId && store.missions.details(mission.project_id, board.sourcePlanId);
  const ready = game?.saved && !live ? `<a class="action" href="${base}/canvas?revision=${e(revision)}">Play on Canvas</a>` :
    render ? filmReview(base, path, render, board, recipe, plan) :
      recipe && mission.complete ? '<p>Private video playback is unavailable on this host.</p>' : '';
  const steps = mission.tasks.map(task => ({
    specialist: task.specialist,
    state: task.browser_qa_outcome || task.run_state || (live && task === current ? 'next' : 'waiting')
  }));
  const active = current?.run_state ? 'Assigned' : 'Next up';
  const message = status || (live ? active + ' · ' + current.specialist : 'Check the mission status.');
  const latest = game && mission.tasks.findLast(task => task.action === 'plan' && task.run_state === 'completed' && task.answer);
  const excerpt = latest && [...latest.answer];
  const advice = latest ? `<p class="production-advice"><strong>${e(latest.specialist)}</strong> · ${e(excerpt.slice(0, 200).join(''))}${excerpt.length > 200 ? '…' : ''}</p>` : '';
  const html = `<strong role="status">${e(message)}</strong>
    ${ready}
    ${best && !live ? `<a href="${base}/canvas?revision=${e(game.revisionId)}">Play original</a>
      <a href="#repairs">Compare repair attempts</a>` : ''}
    ${reports.map(report => `<a href="${browserReportLink(base, report.revisionId, report.id)}">${e(report.profile)} check · ${e(report.outcome)} · ${report.passed}/${report.total} steps</a>`).join('')}
    <div data-advice>${advice}</div>
    ${mission.complete ? '' : `<ol>${steps.map(step => `<li><span>${e(step.specialist)}</span>
      <b data-state="${e(step.state)}">${e(step.state)}</b></li>`).join('')}</ol>
      <div class="row">${mission.state === 'draft' ? '<a class="action" href="#mission-authority">Review permissions</a>' :
        `<a href="#mission-authority">Mission controls</a><a href="${path}">Refresh progress</a>`}
        <a href="#mission-reports">Specialist reports</a></div>`}
    ${recipe ? `<a href="${base}/content/cuts/${e(recipe.cutId)}">Open timeline</a>` : ''}
    ${game && !game.saved ? `<a href="${base}/canvas">Open live Canvas</a>` : ''}`;
  return { live, html, message, steps, advice };
}
