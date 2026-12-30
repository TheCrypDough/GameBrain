import {writingRoom} from './writer-page.mjs';
import {chapterLimit} from './store.mjs';

function sourcePanel(base,revision,side,e){
  const approved=revision.accepted?.revision===revision.id;
  return `<section class="md-source" data-source="${side}">
    <div class="ms-line">
      <strong class="md-letter">${side}</strong>
      <a target="_blank" rel="noopener" href="${base}/${revision.id}" dir="auto">${e(revision.title)} · v${revision.version} ↗</a>
      <small>${approved?'Approved source':revision.id===revision.latest?'Latest draft':'Earlier draft'}</small>
    </div>
    <label><span class="md-read">Draft ${side}</span><textarea readonly spellcheck="false" dir="auto" class="ms-text" rows="9">
${e(revision.body)}</textarea></label>
    <div class="ms-line">
      <button type="button" class="quiet" data-add>Add from ${side}</button>
      <button type="button" class="quiet" data-team-excerpt>For team</button>
      <small data-portion></small>
    </div>
  </section>`;
}

export function draftHistory(base,row,e){
  if(!row)return '';
  return `<details class="md-history"><summary>Drafts compared · Private</summary>
    <p><a href="${base}/${row.first}">A · ${e(row.titleA)} · v${row.versionA}</a>
    <br><a href="${base}/${row.second}">B · ${e(row.titleB)} · v${row.versionB}</a></p>
    ${row.reason?`<p class="prose" dir="auto">${e(row.reason)}</p>`:''}
    <p>The writer could change any words. These links record the pair, not authorship of a line.</p>
    <a href="${base}/${row.first}/drafts?with=${row.second}">Reopen this comparison</a>
  </details>`;
}

export function draftDesk({base,root,drafts,next},e){
  const {first,second,choices}=drafts;
  const path=base+'/'+first.id+'/drafts';
  const others=choices.flatMap((group,i)=>group.filter(row=>row.id!==first.id).map(row=>
    `<option value="${row.id}"${row.id===second?.id?' selected':''}>${i+1} · ${e(row.title)} · v${row.version}</option>`));
  const same=second&&second.chapter===first.chapter;
  const target=first.id===first.latest?first:same&&second.id===first.latest?second:null;
  return `<div class="ms md-desk">
    <nav aria-label="Manuscript navigation"><a href="${base}/${first.id}">← Read draft A</a>
      <a href="${base}/map">Chapter map</a><a href="${base}/reading">Reading copy</a>
    </nav>
    <div class="ms-line md-heading"><h1>Compare drafts</h1><span class="ms-kicker">Private</span></div>
    ${others.length?`<details class="md-choose"${second?'':' open'}><summary>${second?'Choose another pair':'Choose a second draft'}</summary>
    <form method="get" class="md-pick" action="${path}">
      <label>Compare ${e(first.title)} · v${first.version} with<select name="with">${others.join('')}</select></label>
      <button type="submit" class="quiet">Open pair</button>
      ${second?`<a href="${base}/${second.id}/drafts?with=${first.id}">Swap sides</a>`:''}
    </form></details>`:''}
    ${!second?`<section class="md-empty"><h2>Keep the first version</h2>
      <p>Compare a different chapter or save another version of this one. You can paste an alternative or bring in a text file. Earlier drafts stay available.</p>
      <a class="action" href="${base}/${first.latest}/edit">Make another draft</a></section>`:
    `<div data-manuscript data-draft-desk>
      <div id="pair" class="ms-line md-diff">
        <button type="button" class="quiet" data-change="back">Previous</button>
        <button type="button" class="quiet" data-change="next">Next change</button>
        <button type="button" class="quiet" data-change="all">Both in full</button>
        <a href="#writing-room">Writing room</a>
        <a href="#your-draft">Your draft ↓</a>
        <small data-diff aria-live="polite"></small>
      </div>
      <div class="md-pair">${sourcePanel(base,first,'A',e)}${sourcePanel(base,second,'B',e)}</div>
      ${writingRoom({root,drafts},e)}
      <form id="your-draft" class="md-write" method="post" action="${path}">
        <input type="hidden" name="id" value="${next}">
        <input type="hidden" name="second" value="${second.id}">
        <div class="ms-line"><h2>Your draft</h2>
          <button type="button" class="quiet" data-revert disabled>Undo addition</button>
          <a href="#pair">Sources ↑</a>
          <span data-count></span>
        </div>
        <p data-insert aria-live="polite">Highlight a passage or add the whole visible text. The next addition starts a paragraph.</p>
        <label>New text<textarea name="body" class="ms-text" maxlength="${chapterLimit}" dir="auto" rows="10" required></textarea></label>
        <div class="md-target">
          <label>Chapter title<input name="title" value="${e(target?.title??first.title)}" maxlength="100" required></label>
          <label>Save as<select name="parent">
            ${target?`<option value="${target.id}"${same?' selected':''}>Next draft of ${e(target.title)} · v${target.version+1}</option>`:''}
            <option value=""${same&&target?'':' selected'}>Separate chapter · v1</option>
          </select></label>
        </div>
        <details class="md-note"><summary>What do you want to keep?</summary>
          <p>Listen for a voice you recognize. Which version lands the emotion? Look at the prose, what changes in the plot and where the pace slows.</p>
          <label>Private writing note<textarea name="reason" rows="3" maxlength="1200" dir="auto"></textarea></label>
        </details>
        <div class="ms-line"><button class="action" type="submit">Save private draft</button>
          <a href="${base}/${first.id}">Cancel</a></div>
        <p>Saving keeps both originals and a link to each. Approval for film or play stays separate. Saving a chapter does not contact the team.</p>
        <p role="status"></p>
      </form>
    </div><script type="module" src="/manuscript/client.mjs"></script>`}
  </div>`;
}
