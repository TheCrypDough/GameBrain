import {breakdownPage} from './breakdown.mjs';
import {selectionPage} from './selection-page.mjs';
import {sequencePage} from './sequence-page.mjs';
import {scriptReviewPanel} from './review-page.mjs';
import {lineLimit} from '../voice-direction.mjs';
import {screenplayLimits as limits} from './format.mjs';

const tag=(text,key,attributes='')=>`<button class="quiet" data-sc-${key} type="button" ${attributes}>${text}</button>`;
export const adaptScript=(base,{decision,start,end})=>`${base}/screenplays?decision=${decision}&amp;start=${start}&amp;end=${end}`;

function shelf({current,source,versions,url},base,e){
  const target=source?adaptScript(base,source):url;
  const choices=versions.filter(v=>v.id===v.latest||v.id===v.chosen||v.thread===current?.thread);
  const label=v=>e(v.title)+' · v'+v.version+(v.id===v.chosen?' · Production':v.id===v.latest?' · Latest':' · Earlier');
  const groups=Map.groupBy(choices,v=>v.thread);
  return `<nav class="sc-shelf" aria-label="Screenplay versions">
    <label>${source?'Choose a script for this passage':'Screenplays and versions'}
      <select data-sc-shelf><option value="${target}">New screenplay</option>
      ${Array.from(groups.values(),items=>`<optgroup label="${e(items[0].title)}">
        ${items.map(v=>`<option value="${target}${source?'&amp;':'?'}script=${v.id}"${v.id===current?.id?' selected':''}>${label(v)}</option>`).join('')}
      </optgroup>`).join('')}</select></label>
    ${tag('Open','open')}
    ${current?`<a href="${url}">New script</a>`:''}
    <a href="${base}">Manuscript</a>
    <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
  </nav>`;
}

function production({current:c,url},e){
  if(!c)return '';
  const chosen=c.chosen===c.id,previous=c.decisions[0];
  const status=chosen?'Production version · v'+c.version:c.chosen?
    `<a href="${url}?script=${c.chosen}">In production · v${previous.version}</a>`:'No version chosen';
  const issues=c.problems.map(x=>`<li><a href="#scene-${c.scenes[x.index].key}" data-sc-go="${x.index}">Scene ${x.index+1}</a> · ${e(x.reason)}</li>`);
  return `<section id="production" class="sc-production">
    <h2>Production</h2>
    <p><strong>${status}</strong>${c.id!==c.latest?` · <a href="${url}?script=${c.latest}">Open latest draft</a>`:''}</p>
    ${issues.length?`<details open><summary>Check saved v${c.version} · ${issues.length}</summary><ul>${issues.join('')}</ul></details>`:''}
    ${chosen||!issues.length?`<details data-sc-decision>
      <summary>${chosen?'Withdraw this version':'Use v'+c.version+' for production'}</summary>
      <p>${chosen?'Remove this choice. Saved work and earlier decisions stay available.':
        'Make this the source for new screen work.'+(c.chosen?' It replaces v'+previous.version+' for new work.':'')}
        This leaves the book unchanged and publishes nothing.</p>
      ${tag(chosen?'Confirm withdrawal':'Confirm v'+c.version,'decide')}
    </details>`:''}
    ${c.decisions.length?`<details><summary>Decisions · ${c.decisions.length}</summary>
      <ol>${c.decisions.map(d=>`<li>${d.action==='use'?'Selected':'Withdrew'} <a href="${url}?script=${d.revision}">v${d.version}</a> · ${d.created.slice(0,10)}</li>`).join('')}</ol>
    </details>`:''}
  </section>`;
}

function rewrite(trial,base,e){
  if(!trial)return '';
  const {rows,ref}=trial;
  return `<section class="sc-rewrite" data-sc-rewrite tabindex="-1" aria-labelledby="sc-what-if" hidden>
    <div class="sc-view">
      <h2 id="sc-what-if">What if?</h2>
      <a href="${base}/continuity?ref=${ref}&amp;trace=1#production" target="_blank" rel="noopener">Follow the consequences ↗</a>
    </div>
    <label>Linked guidance<select data-sc-rule>
      ${rows.map((r,i)=>`<option value="${i}">${r.proposal?'Draft':'In use'} · ${r.label} · ${e(r.name)} · v${r.version} · ${r.medium}</option>`).join('')}
    </select></label>
    <blockquote dir="auto" data-sc-guide></blockquote>
    <label>Try it as<select data-sc-use>
      <option value="notes">Private direction</option>
      <option value="action">Action on the page</option>
      <option value="speech">Dialogue</option>
    </select></label>
    <label hidden data-sc-who>Character<input data-sc-speaker dir="auto" maxlength="80"></label>
    <label><span data-sc-prompt></span>
      <textarea rows="2" dir="auto" data-sc-wording maxlength="1800"></textarea>
    </label>
    <div class="sc-tools">
      ${tag('Add direction','try')+tag('Replace selected words','replace','hidden')+
        tag('Undo edit','revert','hidden')+tag('Discard wording','reset','hidden')}
    </div>
    <p data-sc-explain role="status"></p>
    <details hidden data-sc-again>
      <summary>Compare this scene</summary>
      <div class="sc-versions">
        <div><small>Saved page</small><p dir="auto" data-sc-before></p></div>
        <div><small>Draft</small><p dir="auto" data-sc-after></p></div>
      </div>
    </details>
    <p><small>Save a new draft or alternative. The selected production version stays in place.</small></p>
  </section>`;
}

export function screenplayPage({base,root,project,screenplay},e){
  if(screenplay.breakdown)return breakdownPage(screenplay,root,e);
  if(screenplay.selection)return selectionPage(base,screenplay,e);
  if(screenplay.sequence)return sequencePage(project,screenplay,e);
  const {url,current:c,source,next,choice,first}=screenplay;
  const config={url,trial:screenplay.trial,marks:screenplay.marks,review:screenplay.review&&{mark:screenplay.review.mark},current:c&&{id:c.id,title:c.title,version:c.version,scenes:c.scenes,links:c.links,
    boards:c.boards,plays:c.plays,prior:c.prior,chosen:c.chosen,latest:c.latest},source,next,choice,first};
  const older=c&&c.id!==c.latest;
  return `<div class="ms script-desk" data-screenplay="${e(JSON.stringify(config))}">
    ${shelf(screenplay,base,e)}
    <header class="sc-bar">
      <div><span class="ms-kicker">${e(project.title)} · Private</span>
      <h1>Screenplay</h1></div>
      <div class="sc-tools">
        <span data-sc-state>${c?'Saved v'+c.version:'New script'}</span>
        ${older?'':`<button class="action" type="button" data-sc-save>${c?'Save v'+(c.version+1):'Save script'}</button>`}
        ${c?tag('Save alternative','fork'):''}
        ${c?`<a class="quiet" data-sc-sequence href="${url}?script=${c.id}&amp;sequence=1" target="_blank" rel="noopener">Review sequence · v${c.version} ↗</a>`:''}
        ${c?`<a class="quiet" data-sc-breakdown href="${url}?script=${c.id}&amp;breakdown=1" target="_blank" rel="noopener">Script breakdown · v${c.version} ↗</a>`:''}
        ${c?`<details class="sc-share">
          <summary>Export v${c.version}</summary>
          <div><p>Only the saved screenplay. Source links and private notes stay out. Turn off browser headers and footers for a clean print.</p>
            <a href="${url}?script=${c.id}&amp;export=fountain" download>Fountain text</a>
            <a href="${url}?script=${c.id}&amp;export=fdx" download>Final Draft XML (.fdx)</a>
            ${tag('Print / PDF','print')}
          </div>
        </details>`:''}
      </div>
    </header>
    <p class="sc-status" data-sc-status role="status" aria-live="polite"></p>
    ${older?'<p class="ms-stale">You opened an earlier version. Keep any edits as an alternative.</p>':''}
    ${c?.parent?`<small>Based on <a href="${url}?script=${c.parent}">an earlier version</a></small>`:''}
    ${source&&c?`<section class="sc-attach" data-sc-attach>
      <h2>Bring in the selected passage</h2><blockquote dir="auto">${e(source.text)}</blockquote>
      <div class="sc-tools">${tag('Add as new scene','append')}${tag('Link to this scene','attach-here')}
        <a href="${url}?script=${c.id}">Leave it out</a></div>
    </section>`:''}
    <label class="sc-title">Script title<input data-sc-title maxlength="${limits.title}" dir="auto" value="${e(c?.title??source?.title??'')}" placeholder="Untitled screenplay"></label>
    <div class="sc-grid">
      <aside class="sc-left">
        <div class="sc-scenes-head"><h2>Scenes <small data-sc-total></small></h2>${tag('+ Scene','add')}</div>
        <select aria-label="Scene" data-sc-jump></select>
        <ol class="sc-scenes" data-sc-scenes></ol>
        <div class="sc-tools sc-order">${tag('↑','up','aria-label="Move scene earlier"')+
          tag('↓','down','aria-label="Move scene later"')+tag('Remove','remove')}</div>
        <div data-sc-restore hidden>${tag('Undo removal','undo')}</div>
        ${production(screenplay,e)}
      </aside>
      <section class="sc-work" aria-label="Screenwriting desk">
        <div class="sc-view">
          <div class="sc-tools" role="group" aria-label="Script views">
            <button type="button" data-mode="edit" aria-pressed="true">Write</button>
            <button type="button" data-mode="scene" aria-pressed="false">Preview scene</button>
            <button type="button" data-mode="all" aria-pressed="false">Read script</button>
          </div><span data-sc-count></span>
        </div>
        ${rewrite(screenplay.trial,base,e)}
        ${scriptReviewPanel(screenplay,project,e)}
        <div data-sc-book class="sc-book" hidden>
          <a target="_blank" rel="noopener" data-sc-chapter></a>
          <span class="ms-stale" data-sc-stale hidden>Earlier chapter approval</span>
          <blockquote dir="auto" data-sc-words></blockquote>
          <div class="sc-tools">
            ${tag('Insert as action','copy')}<a target="_blank" rel="noopener" data-sc-follow>Follow this passage ↗</a>
            ${tag('Unlink','unlink')}
          </div>
        </div>
        ${c&&c.chosen===c.id?`<div class="sc-tools sc-to-film" data-sc-to-film>
          <a class="action" data-sc-film target="_blank" rel="noopener" hidden></a>
          <a class="quiet" data-sc-play target="_blank" rel="noopener" hidden></a>
          <small data-sc-film-note></small>
        </div>`:''}
        ${c&&c.chosen===c.id?`<details class="sc-audition" data-sc-auditions="${lineLimit}" hidden>
          <summary>Audition dialogue · <span data-sc-line-count></span></summary>
          <label>Spoken line<select data-sc-lines></select></label>
          <blockquote data-sc-speech dir="auto"></blockquote>
          <div class="sc-tools">
            <a class="action" data-sc-audition target="_blank" rel="noopener">Direct this line ↗</a>
            <small data-sc-speech-help></small>
          </div>
        </details>`:''}
        ${c?.boards.length?'<details data-sc-boards hidden></details>':''}
        ${c?.plays.length?'<details data-sc-games hidden></details>':''}
        <div data-sc-editor>
          <label>Scene heading<input data-sc-heading dir="auto" maxlength="${limits.heading}" placeholder="INT. FERRY TERMINAL – NIGHT"></label>
          <div class="sc-tools sc-compose" role="group" aria-label="Add to script">
            ${tag('Action','action')+tag('Dialogue','dialogue')+tag('Transition','transition')}
          </div>
          <textarea data-sc-body aria-label="Scene text" dir="auto" rows="14" maxlength="${limits.body}" placeholder="The last ferry pulls away. A light blinks beneath the water."></textarea>
          <p class="sc-help" data-sc-help></p>
          <details><summary>How to write dialogue</summary>
            <p>Type @ followed by a character name. Start the speech on the next line. Use a blank line to return to action. Start a transition with &gt;.</p>
            <pre>@MIRA
(under her breath)
It saw us.</pre>
          </details>
          <div class="sc-tools sc-mark">${tag('Mark assets','mark-assets','aria-haspopup="dialog"')}
            ${tag('Undo asset marks','unmark','hidden')}
            <small data-sc-mark-status role="status">Keep the codes in private notes</small></div>
          <details><summary>Private direction notes <span data-sc-has-note></span></summary>
            <label>Keep off the page<textarea rows="4" maxlength="${limits.notes}" data-sc-notes dir="auto"></textarea></label>
          </details>
          <p class="sc-help" data-sc-unlinked>To adapt a book, select words in an approved chapter, choose <b>Follow this passage</b> and open a screenplay.</p>
        </div>
        <article class="sc-paper" data-sc-paper hidden aria-label="Formatted script"></article>
      </section>
    </div>
    <dialog class="sc-codes" data-sc-assets aria-labelledby="sc-code-heading">
      <div class="sc-tools"><h2 id="sc-code-heading">Mark assets</h2>${tag('Cancel','asset-close')}</div>
      <p>Choose the people, wardrobe, locations or sounds this scene needs. Only their codes go in your private notes.</p>
      <div class="sc-tools"><input type="search" maxlength="100" aria-label="Search assets" placeholder="Find an asset" autofocus>
        <a href="${root}/content/register" target="_blank" rel="noopener">Register ↗</a></div>
      <div data-sc-asset-list></div>
      <div data-sc-asset-selection></div>
      <label><input type="checkbox" data-sc-asset-follow> Follow the latest versions</label>
      <details data-sc-asset-scenes><summary>Choose scenes</summary><div></div></details>
      <p role="status"></p>
      <div class="sc-tools">${tag('Refresh','asset-refresh')}<button class="action" data-sc-asset-apply type="button" disabled>Add to notes</button></div>
    </dialog>
    <noscript>Enable JavaScript to write a screenplay.</noscript>
  </div>
  <script type="module" src="/screenplay/client.mjs"></script>`;
}
