import {chapterLimit} from './store.mjs';
import {draftDesk,draftHistory} from './draft-page.mjs';
import {sceneFields} from '../story-lab/scene.mjs';
import {readingPage} from './reading-page.mjs';
import {narrationPage} from './narration-page.mjs';
import {crewPanel} from './crew-page.mjs';
import {stage} from '../story-lab/page.mjs';
import {reworkPage} from './rework.mjs';
import {impactLink,impactPage} from './impact-page.mjs';
import {plannedPage} from './beat-page.mjs';
import {outlinePage} from './outline-page.mjs';
import {consequencesPage} from './consequences-page.mjs';
import {continuityPage} from './continuity-page.mjs';
import {promisesPage} from './promises-page.mjs';
import {lookPage} from './look-page.mjs';
import {progressPage} from './progress-page.mjs';
import {screenplayPage} from '../screenplay/page.mjs';
import {finderPage} from './find-page.mjs';
import {chapterMapPage} from './chapter-map-page.mjs';
import {comparisonPage} from './compare-page.mjs';
import {filmFieldsPage,filmList,filmPreview,formatChoice} from './film-page.mjs';

function contents({items,base,chapter},e){
  return `<div class="ms-contents">
    ${items.length?`<details><summary>Chapters · ${items.length}</summary>
      <ol>${items.map((row,i)=>`<li><a href="${base}/${row.id}"${chapter?.latest===row.id?' aria-current="page"':''}>
        <span>${String(i+1).padStart(2,'0')}</span>${e(row.title)}</a></li>`).join('')}</ol>
    </details>`:''}
    ${chapter?`<details><summary>Versions · ${chapter.history.length}</summary>
      <ol>${chapter.history.map(row=>`<li><a href="${base}/${row.id}"${row.id===chapter.id?' aria-current="page"':''}>
        <span>v${row.version}</span>${e(row.title)}${chapter.accepted?.revision===row.id?' · Source':''}</a></li>`).join('')}</ol>
    </details>`:''}
    ${items.length?`<a href="${base}/map">Chapter map</a><a href="${base}/new">New chapter</a><a href="${base}/reading">Reading copy</a>`:''}
  </div>`;
}

function compose({base,chapter:c,next,lines,starting},e){
  return `<form class="ms-write" method="post" action="${base}" data-compose>
    <input type="hidden" name="id" value="${next}">
    ${starting?`<p class="ms-kicker">New project · Private</p>
      <h1>Start a book</h1>
      <p>Bring a chapter or write a few lines. Saving creates your project and first draft. You decide later what the film and game can use.</p>`:
    `<input type="hidden" name="parent" value="${c?.id||''}">
      <p class="ms-kicker">Private draft · ${c?'Version '+(c.version+1):'New chapter'}</p>
      <h1>${c?'Revise the chapter':'Write a chapter'}</h1>
      <p>Write or paste your prose here. You choose which version the film and game can draw from.</p>`}
    ${lines?`<details data-ideas class="ms-ideas">
      <summary>Two possible lines from the first discussion</summary>
      ${lines[0].anchor?`<p><strong>From your pitch</strong> · ${e(lines[0].anchor)}</p>`:''}
      <label>Proposed experiment<select data-experiments>
        ${lines.map(item=>`<option data-words="${e(item.line)}" data-check="${e(item.check)}">${e(item.label)}</option>`).join('')}
      </select></label>
      <blockquote data-line-source dir="auto">${e(lines[0].line)}</blockquote>
      <p data-line-check>${e(lines[0].check)}</p>
      <div class="ms-line"><button type="button" class="quiet" data-append hidden>Add as a paragraph</button>
        <button type="button" class="quiet" data-undo hidden>Undo addition</button></div>
      <small data-insert-status aria-live="polite">Nothing changes until you add a line. Save the draft separately.</small>
    </details>`:''}
    <div class="ms-titles">
      ${starting?'<label>Project title<input required name="work" maxlength="120" autocomplete="off"></label>':''}
      <label>Chapter title<input required name="title" maxlength="100" value="${e(c?.title||'')}" autocomplete="off"></label>
    </div>
    <details class="ms-import" data-file-desk hidden>
      <summary>Bring in a text file</summary>
      <p>Open a UTF-8 .txt or .md file up to 4 MB. Preview stays in this browser. Only the words in your draft go to Studio when you save.</p>
      <label>Choose a file<input type="file" accept=".txt,.md" data-file></label>
      <div data-file-preview hidden>
        <label>Preview · Select a passage or use the whole file
          <textarea rows="7" readonly dir="auto" spellcheck="false" data-file-text></textarea></label>
      </div>
      <div class="ms-line">
        <button class="quiet" type="button" disabled hidden data-file-add>Add to draft</button>
        <button class="quiet" type="button" hidden data-file-undo>Undo addition</button>
      </div>
      <small data-file-status aria-live="polite"></small>
    </details>
    <label>Manuscript<textarea class="ms-text" required name="body" maxlength="${chapterLimit}" rows="13" spellcheck="true" dir="auto"${starting?' placeholder="What changes on the first page?"':''}>
${e(c?.body||'')}</textarea></label>
    <div class="ms-line"><button type="submit" class="action">Save private draft</button>
      ${c?`<a href="${base}/${c.id}">Cancel</a>`:''}<span data-count></span></div>
    <p role="status"></p>
  </form>`;
}

function decision({base,chapter:c,approval,affected}){
  const current=c.accepted?.revision===c.id;
  const explain=c.accepted&&!current?`<p>Film and game use <a href="${base}/${c.accepted.revision}">version ${c.accepted.version}</a>.</p>`:'';
  const action=current?'withdraw':'approve';
  if(!current&&c.latest!==c.id)return explain;
  const form=`${impactLink(base,c,affected)}<form class="ms-decision" method="post" action="${base}/${c.id}/decide">
    <input type="hidden" name="id" value="${approval}"><input type="hidden" name="prior" value="${c.lastDecision||''}">
    <input type="hidden" name="action" value="${action}">
    ${affected?'':current||c.accepted?'<p>Existing takes keep their original source. Review them again before further production.</p>':
      '<p>Approve this version for private adaptations. You’ll choose the passage and the words the audience sees.</p>'}
    <button type="submit" class="${current?'quiet':'action'}">${current?'Withdraw approval':'Approve v'+c.version+' for adaptations'}</button>
    <p role="status"></p></form>`;
  return current?`<details id="source-decision"><summary>Change approval</summary>${form}</details>`:
    `<div id="source-decision">${explain}${form}</div>`;
}

function screens(){
  const field=(key,label,hint='')=>{
    const max=sceneFields[key][1];
    const attr=`required name="${key}" maxlength="${max}" placeholder="${hint}"`;
    return `<label>${label}${max>135?`<textarea rows="2" ${attr}></textarea>`:`<input ${attr}>`}</label>`;
  };
  return `<section>
    <h3>Direct the opening</h3>
    <p>The audience sees the scene title, captions and choices. Your passage and character notes stay in Studio.</p>
    ${field('title','Scene title')}
    <div class="ms-pair">${field('actor','Whose scene is it?') }${field('want','What do they want? · Private')}</div>
    ${field('opening','Opening caption','What can we see or hear?')}
    ${field('clue','A clue that survives Skip','What must the player notice?')}
    ${field('line','A line before the decision','What puts the choice under pressure?')}
    <label>After Skip · Optional<textarea rows="2" name="reminder" maxlength="${sceneFields.reminder[1]}" placeholder="Leave blank to repeat the spoken line."></textarea></label>
    </section>
    <section><h3>Give the player two ways out</h3>
    <p>Let each action change something now and something later. The film follows one path.</p>
    <div class="ms-pair">${['left','right'].map((k,i)=>`<fieldset><legend>Path ${'AB'[i]}</legend>
      ${field(k,'Action') }${field(k+'Reply','What happens now?') }
      <label>Outcome to remember · Optional<input name="${k}Value" maxlength="100" placeholder="Defaults to the action."></label>
      ${field(k+'Later','What changes later?')}
      <label class="ms-radio"><input type="radio" name="film" value="${k}" required>Film path ${'AB'[i]}</label>
    </fieldset>`).join('')}</div></section>
    <p>Studio sets reading time and starts with text cards. You can change the staging, timing and story details in Story lab.</p>`;
}
function relink({prior,facts,rework},e){
  const current=facts.some(f=>prior.source?.id===f.id&&prior.source?.version===f.version);
  return `<input type="hidden" name="parent" value="${prior.id}">
    ${rework?'':`<h3>Compare with the previous source</h3>
    <p class="ms-quote">${e(prior.passage.text)}</p>`}
    ${prior.source?`<label>Story bible fact<select name="fact" required>
      ${!current?'<option value="" disabled selected>Choose again after a source change</option>':''}
      <option value="none">Continue without a fact</option>
      ${facts.map(f=>`<option value="${f.id}.${f.version}"${current&&f.id===prior.source.id?' selected':''}>${e(f.title)} · v${f.version}</option>`).join('')}
    </select></label>`:''}
    <p>This creates a new take with the selected source. The existing scene text and choices carry over for you to review. Previous approvals stay on the original take.</p>`;
}
function adapt(view,e){
  const {base,chapter:c,next,prior,film,selection}=view;
  const action=prior?'relink':film?'film':'adapt';
  return `<form class="ms-adapt" method="post" action="${base}/${c.id}/${action}" data-adapt>
    <input type="hidden" name="id" value="${next}"><input type="hidden" name="decision" value="${c.accepted.id}">
    <input type="hidden" name="start" value="${selection?.start??''}"><input type="hidden" name="end" value="${selection?.end??''}">
    <p class="ms-kicker">Source · v${c.version}</p>
    <h2>${prior?'Update the source for '+e(prior.scene.title):view.previousFilm?'Rework '+e(view.previousFilm.board.title):'Adapt a passage'}</h2>
    ${view.rework?reworkPage(view,e):prior?'':formatChoice(view)}
    <p>Choose a paragraph or highlight up to 1,100 characters in the chapter.</p>
    <div class="ms-line"><button type="button" class="quiet" data-previous>Previous</button>
      <span data-index></span><button type="button" class="quiet" data-next>Next</button></div>
    <p class="ms-quote" data-excerpt></p>
    <p data-selected aria-live="polite"></p>
    <a data-progress-link hidden href="${base}/${c.id}/progress" target="_blank" rel="noopener">Follow this passage ↗</a>
    <noscript>Enable JavaScript to select a passage.</noscript>
    ${prior?relink(view,e):film?filmFieldsPage(crewPanel(view,e),view.previousFilm,e):crewPanel(view,e)+screens()}
    <div class="ms-line">
      ${prior||film?'':'<button type="button" class="quiet" data-preview-mine disabled>Preview my scene</button>'}
      <button class="action" type="submit" disabled>${prior?'Save another take':view.previousFilm?'Save new storyboard':film?'Save storyboard':'Watch and play this scene'}</button>
    </div>
    <p role="status"></p>
  </form>`;
}

function rehearsal(){
  return `<dialog class="ms-preview sl" data-preview aria-labelledby="preview-scene">
    <header><div><small>Private rehearsal · Unsaved</small>
      <h2 id="preview-scene" dir="auto">Scene preview</h2></div>
      <button type="button" class="quiet" data-dismiss autofocus>Close</button>
    </header>
    <p data-preview-status role="status"></p>
    <div data-preview-ready hidden>
      <div data-versions hidden>
        <div role="group" aria-label="Compare versions">
          <button type="button" data-version="crew">Crew proposal</button>
          <button type="button" data-version="mine">With my lines</button>
        </div>
        <p data-what-changed></p>
      </div>
      ${stage()}
      <footer>
        <div><strong data-credit></strong><p data-lesson></p></div>
        <button type="button" class="quiet" data-find-cue>Edit this cue</button>
      </footer>
    </div>
  </dialog>`;
}
function pitchPage({base,project,revision,next,formats,hasPlan},e){
  return `<div class="ms ms-first" data-book-pitch>
    <nav aria-label="Pitch navigation"><a href="${base}/${revision}">← Back to chapter</a></nav>
    <form class="ms-write" method="post" action="${base}/${revision}/pitch">
      <input type="hidden" name="requestId" value="${next}">
      <p class="ms-kicker">Private discussion · ${e(project.title)}</p>
      <h1>What should the team explore?</h1>
      <p>Who wants what, and what could it cost them?</p>
      <label>Start my pitch with
        <select name="formats" required>${Object.entries(formats).map(([key,text])=>
          `<option value="${key}">${e(text||'Just my words')}</option>`).join('')}</select>
      </label>
      <label>My pitch
        <textarea name="brief" required rows="4" maxlength="1550" dir="auto" aria-describedby="pitch-scope"
          placeholder="Every time the clock strikes, the town gets another hour. Only its keeper remembers who went missing."></textarea>
      </label>
      <p id="pitch-scope">Only the opening and your pitch enter the brief. Your chapter stays private.
        ${hasPlan?'Your saved plan stays in place.':'Review the suggested formats next.'}</p>
      <div class="ms-line">
        <button type="submit" class="action">Save private pitch</button>
        <span>No agent runs until you ask.</span>
      </div>
    </form>
  </div>`;
}

function read(view,e){
  const {chapter:c,root,base,takes}=view;
  const approved=c.accepted?.revision===c.id,latest=c.latest===c.id;
  return `<div class="ms-desk">
    <section class="ms-page">
      <p class="ms-kicker">${approved?'Approved for adaptations':latest?'Private draft':'Earlier draft'} · v${c.version}</p>
      <h1>${e(c.title)}</h1>
      <div class="ms-line">
        <a href="${base}/${latest?c.id+'/edit':c.latest}">${latest?'Revise chapter':'Open latest draft'}</a>
        <a href="${base}/continuity?look=questions&amp;source=chapter.${c.id}">Find questions in this chapter</a>
        <a data-listen-draft href="${base}/${c.id}/listen">Hear this draft</a>
        <a data-first-writers href="${base}/${c.id}/drafts?with=single">Write with the team</a>
        <a href="${base}/${c.id}/drafts">Compare drafts</a>
        ${approved||latest?`<a data-ct-pin="${c.id}" href="${base}/continuity#reference">Keep selected words for continuity</a>`:''}
        ${view.hasPitch?`<a href="${root}/idea">Open team discussion</a>`:
          `<a data-plan-book href="${base}/${c.id}/pitch">Plan with the team</a>`}
        ${approved?'<a href="#adapt">Adapt a passage</a>':''}
        ${takes.length?'<a href="#takes">Scenes · '+takes.length+'</a>':''}
        <span data-count></span>
      </div>
      <label class="ms-reader">Chapter text<textarea class="ms-text" readonly rows="14" data-body>
${e(c.body)}</textarea></label>
      ${draftHistory(base,view.combined,e)}
    </section>
    <div id="adapt">
      ${!approved?`<h2>Film and game</h2>${decision(view)}`:''}
      ${filmList(view,e)}
      ${takes.length?`<details id="takes" open><summary>Scenes from v${c.version} · ${takes.length}</summary>
        ${takes.map(t=>`<div class="ms-line"><a href="${root}/story-lab/${t.id}">${e(t.title)} · Take ${t.version}${t.version<t.latest?' · Earlier':''}</a>
          <a href="${base}/${c.id}/compare?take=${t.id}" aria-label="Compare passage for ${e(t.title)}">Compare passage</a></div>`).join('')}
      </details>`:''}
      ${approved?adapt(view,e)+decision(view):''}
    </div>
  </div>`;
}

export function manuscriptContent(view,e){
  if(view.aloud)return narrationPage(view,e);
  if(view.progress)return progressPage(view,e);
  if(view.screenplay)return screenplayPage(view,e);
  if(view.finder)return finderPage(view,e);
  if(view.planned)return plannedPage(view,e);
  if(view.outline)return outlinePage(view,e);
  if(view.trace)return consequencesPage(view,e);
  if(view.look)return lookPage(view,e);
  if(view.promises)return promisesPage(view,e);
  if(view.continuity)return continuityPage(view,e);
  if(view.drafts)return draftDesk(view,e);
  if(view.pitch)return pitchPage(view,e);
  if(view.starting)return `<div class="ms ms-first" data-manuscript>
    <nav aria-label="Manuscript navigation"><a href="/studio">← Studio</a></nav>
    ${compose(view,e)}
  </div><script type="module" src="/manuscript/client.mjs"></script>`;
  if(view.impact)return impactPage(view,e);
  if(view.chapterMap)return chapterMapPage(view,e);
  if(view.comparison)return comparisonPage(view,e);
  if(view.reading)return readingPage(view,e);
  const {root,base,project,edit}=view;
  return `<div class="ms" data-manuscript>
    <nav aria-label="Manuscript navigation"><a href="${root}">← ${e(project.title)}</a>
      <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
      <a href="${root}/production">Production plan</a><a href="${base}/screenplays">Screenplays</a><a href="${base}/outlines">Outlines</a><a href="${base}/continuity">Continuity</a><a href="${base}/continuity?promises=1">Questions and payoffs</a><a href="${root}/bible">Story bible</a><a href="${root}/story-lab">Story lab</a>
    </nav>
    <div class="ms-heading"><strong>Manuscript</strong>${contents(view,e)}</div>
    ${view.rule?`<details class="ms-reference" data-plan-rule><summary>${e(view.rule.title)}</summary>
      <p class="prose">${e(view.rule.body)}</p><p>This stays outside your chapter. <a href="${root}/production">Review the plan</a></p></details>`:''}
    ${edit?compose(view,e):read(view,e)}
  </div>${view.film?filmPreview():view.offer?rehearsal():''}<script type="module" src="/manuscript/client.mjs"></script>`;
}
