import {canvasLines} from './canvas-lines.mjs';
import {filmFieldsPage,filmPreview,timingPlayer} from '../manuscript/film-page.mjs';
import {scriptHref} from '../screenplay/shots.mjs';
import {crewPanel} from '../manuscript/crew-page.mjs';

function cueTestForm(test,e){
  if(!test)return '';
  if(test.reason)return `<p data-sound-check>${e(test.reason)}</p>`;
  const {action,fields,at,delay,effects,selected,clip}=test;
  return `<details class="ms-audition" data-sound-check>
    <summary>Hear both timings · F0 and F${at}</summary>
    <p>Try the team’s idea in shot 1 of this ending. Mix A starts the cue on the cut.
      Mix B waits ${delay} s, rounded to F${at} (${(at/24).toFixed(3)} s) at 24 fps.</p>
    <form method="post" action="${e(action)}" target="_blank" rel="noopener">
      ${Object.entries(fields).map(([name,value])=>`<input type="hidden" name="${e(name)}" value="${e(String(value))}">`).join('')}
      <label>Use the same sound in both mixes
        <select name="cue" required>
          ${selected?'':'<option value="">Choose a pinned sound</option>'}
          ${effects.map(item=>`<option value="${item.version_id}"${selected===item.version_id?' selected':''}>${e(item.title)} · ${e(item.label)}</option>`).join('')}
        </select>
      </label>
      <p>The sound replaces any added cue for this shot. Both mixes use 100% and stop it at the next shot.
        ${clip?'The recorded clip and cue share the mix equally. ':''}The pictures and both later shots stay the same.</p>
      <button type="submit" class="action">Prepare both mixes</button>
      <button type="button" class="quiet" hidden>Stop</button>
      <span role="status"></span>
      <a hidden target="_blank" rel="noopener" class="action">Compare sound ↗</a>
      <p>Studio saves up to two private rehearsals. Existing matches are reused. Your original stays on the cut.</p>
    </form>
  </details>`;
}

function endingReview({note,side},e){
  if(!note)return '';
  const {team}=note;
  const last=team?.replies.at(-1);
  const plan=last?.proposals;
  const pick=plan?.options[plan.recommendation-1];
  return `<aside data-ending-review aria-label="Review direction">
    <div class="ms-line"><b>${note.waited?'Timer chose ':'Chose '}${side}</b>
      <a href="${e(note.path)}" target="_blank" rel="noopener">Original note and clips ↗</a>
    </div>
    <p class="ms-quote" dir="auto">${e(note.observation)}</p>
    ${last?`<p><bdi>${e(last.specialist)}</bdi> ${pick?'recommends':'suggests'} <bdi>${e(pick?.title??last.answer)}</bdi></p>
    <details>
      <summary>See the team’s reasoning</summary>
      ${pick?`<p dir="auto">${e(plan.rationale)}</p>
        <ol>${plan.options.map((option,i)=>`<li><strong>${i+1===plan.recommendation?'Recommended · ':''}${e(option.title)}</strong>
          <p dir="auto">${e(option.goal)}</p><p dir="auto">Tradeoff · ${e(option.tradeoff)}</p></li>`).join('')}</ol>`:''}
      ${team.replies.slice(0,-1).map(reply=>`<p><strong>${e(reply.specialist)}</strong> · <bdi>${e(reply.answer)}</bdi></p>`).join('')}
      <a href="${e(team.path)}" target="_blank" rel="noopener">Open discussion ↗</a>
    </details>`:''}
    ${note.original?`<p><a href="${e(note.original.path)}" target="_blank" rel="noopener">Edit the original footage and sound · Rehearsal ${note.original.number} ↗</a></p>
      <p>The draft below keeps this film’s aspect ratio and shot lengths. It starts with the approved writing. Add any footage and sound after you save.</p>`:''}
    <p>The note and team replies stay out of the storyboard and crew brief unless you add them.</p>
  </aside>`;
}

function directScript({root,script:s},e){
  return `<section data-script-source>
    <p class="ms-kicker"><a href="${scriptHref(root,s)}">Screenplay v${s.version} · Scene ${s.position+1}</a> · ${s.current?'Production choice':'Earlier choice'}</p>
    <h1 dir="auto">${e(s.heading)}</h1>
    <label>Lines to direct · Characters ${s.start+1}–${s.end}
      <textarea rows="5" readonly dir="auto" data-shot-lines>${e('\n'+s.excerpt)}</textarea>
    </label>
    ${s.current?`<div class="ms-line">
      <button type="button" class="action" data-script-invite>Review the crew brief</button>
      <label>Copy selection to
        <select data-shot-target>${[1,2,3].flatMap(n=>[
          `<option value="picture${n}">Shot ${n} · Picture</option>`,
          `<option value="notes${n}">Shot ${n} · Sound</option>`]).join('')}</select>
      </label>
      <button type="button" class="quiet" data-shot-copy>Copy to shot</button>
    </div>
    <p data-shot-note role="status">Ask the crew for three shots or highlight an action or line above and copy it to a shot. The screenplay stays as written.</p>`:
      '<p>The source changed. Open Screenplays for the current choice. This discussion stays with the earlier version.</p>'}
  </section>`;
}

function directChoice({base,choice},e){
  const {side,id,version,fields:f,current}=choice;
  return `<section data-choice-source>
    <p class="ms-kicker"><a href="${base}/${id}#film-a-choice">Take ${version} · Path ${side}</a> · ${current?'Author approved':'Earlier approval'}</p>
    <h1>Film “<bdi>${e(choice.action)}</bdi>”</h1>
    <ol>${[1,2,3].map(n=>`<li><small>0${n} · ${f['name'+n]} · ${f['frames'+n]}f</small>
      <p dir="auto">${e(f['picture'+n])}</p></li>`).join('')}</ol>
    ${current?`<div class="ms-line">
      <button type="button" class="action" data-choice-start="${e(JSON.stringify(f))}">Start with these lines</button>
      <button type="button" class="quiet" data-choice-invite>Review the crew brief</button>
    </div>
    <p data-choice-note role="status">Start with the original timing or see how the crew would stage this path. Your playable scene stays as written.</p>`:
      `<p>Revisit the latest take to direct this path. You can still save an independent film here.</p>`}
  </section>`;
}

export function shortPage(view,e){
  const {base,root,seed,project,next,ending}=view;
  return `<div class="ms" data-short>
    <nav class="ms-heading"><a href="${base}">← Story lab</a><a href="${root}/content/storyboards">Storyboards</a></nav>
    <p class="ms-kicker">Private film · ${e(project.title)}</p>
    ${view.script?directScript(view,e):view.choice?directChoice(view,e):ending?`<h1>Direct ending ${ending.side}</h1>
    <p data-ending-source>Take ${ending.take} · After F${ending.frame} · <bdi>${e(seed.picture1)}</bdi></p>
    ${endingReview(ending,e)}
    ${cueTestForm(ending.note?.audition,e)}
    <div data-edit-intro><p>Turn the action, reaction and consequence into three pictures. Shot 3 starts at frame ${seed.frames1+seed.frames2}.
      Saving this draft leaves the choice you approved unchanged.</p>
    <a data-end-back href="${e(ending.back)}">← Back to the cut</a></div>
    <section data-ending-saved hidden tabindex="-1">
      <h2>Storyboard saved</h2>
      <p>Make a rehearsal in a new tab, then return here. If you made one film on this board, Studio can select it for ${ending.side}. You still review both films.</p>
      <div class="ms-line">
        <a class="action" data-direct-print target="_blank" rel="noopener">Make a rehearsal ↗</a>
        <a data-direct-return="${ending.side}" href="${e(ending.back)}">Find my ${ending.side} rehearsal</a>
        <a data-direct-board target="_blank" rel="noopener">Open storyboard ↗</a>
      </div>
    </section>`:`<h1>Direct a short film</h1>
    ${view.fromPair?`<p data-from-rehearsal>Shot 2 starts at frame ${seed.frames1}. Shot 3 starts at frame ${seed.frames1+seed.frames2}.
      Write the image that should linger. Saving makes a separate storyboard. The original timing exercise stays open.</p>`:`<p>${view.crewId?'You reopened a crew discussion on a fresh desk. Try their cut or copy suggestions into the fields below. Saved boards stay in Storyboards.':seed?'Your two lines open the film. The reveal starts at frame '+seed.frames1+
      '. Write a final image for shot 3. Your original desk is still open.':
      'Set the scene, reveal a detail, then hold on what changed. Try the cut before you save.'}</p>`}`}
    ${canvasLines(view,e)}
    <button type="button" class="quiet" data-short-next hidden></button>
    <div class="ms-desk">
      <section class="ms-monitor" aria-label="Draft timing" data-short-monitor hidden>
        ${timingPlayer(true)}
        <p role="status" data-short-hint></p>
      </section>
      <form class="ms-adapt" method="post" action="${base}/short" data-short-form
        data-lines-from-opening="${e(JSON.stringify(seed??null))}" autocomplete="off">
        <input type="hidden" name="id" value="${next}">
        ${view.script?`<input type="hidden" name="path" value="${e(view.script.path)}">`:view.choice?.current?`<input type="hidden" name="path" value="${e(view.choice.key)}">`:''}
        ${filmFieldsPage(crewPanel(view,e))}
        <p role="status" data-board-status tabindex="-1"></p>
        <button type="submit" class="action"${view.script&&!view.script.current?' disabled':''}>Save storyboard</button>
        <p>Keep the timing on version one. Add stills or footage and make a private MP4 from that board.</p>
      </form>
    </div>
    ${filmPreview()}
    <noscript><p>Enable JavaScript to copy an opening and rehearse the timing here.</p></noscript>
  </div><script type="module" src="/story-lab/short-client.mjs"></script>`;
}
