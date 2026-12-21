import {labels,fields,modes,caps,attempts,tests} from './form.mjs';

function evidence(saved,path,e){
  const {draft,version,created,id,proof,questions,section,available,latest,notes,currentInstall,demo,files}=saved;
  const draftLines=(title,lines)=>lines.length?`<h4>${title}</h4>
    <ul>${lines.map(line=>`<li>${e(line)}</li>`).join('')}</ul>`:'';
  const fileList=(label,names)=>names.length?`<details><summary>${label} · ${names.length}</summary>
    <pre>${e(names.join('\n'))}</pre></details>`:'';
  const go=path+'/'+id;
  const receipt=proof?.install;
  return `<section data-review-snapshot>
    <div class="sr-row"><h2>Review ${version}</h2><time>${e(created.slice(0,10))}</time></div>
    <p>${latest?'Private record':'Earlier record'} · No approval or upload</p>
    ${latest&&saved.next?`<div class="sr-hint"><h3>Next check</h3><p>${e(questions[0])}</p>
      <button class="quiet" type="button" data-fix="${saved.next}">Open ${{idea:'Promise',inventory:'Content',target:'Build'}[saved.next]} →</button></div>`:''}
    <details>
      <summary>${questions.length?questions.length+' open checks':'Notes supplied · still needs owner review'}</summary>
      <ul>${questions.map(q=>`<li>${e(q)}</li>`).join('')}</ul>
    </details>
    <div class="sr-links"><a class="action" href="${path.split('/marketing/')[0]}/canvas?studioWork=steam.${id}">Prepare a crew question</a>
      <a href="${go}/report">Private report · JSON</a></div>
    <h3>AI section · draft</h3>
    <p>Compare these suggestions with the current <a href="https://partner.steamgames.com/doc/gettingstarted/contentsurvey" target="_blank" rel="noopener noreferrer">Steamworks Content Survey</a>. Check the rest of the survey separately.</p>
    ${draftLines('Pre-generated',section.prepared)}
    ${draftLines('Generated during play',section.live)}
    ${section.live.length?`<h4>Safeguards for live output</h4><p>${e(draft.guardrails||'Describe the protections you tested.')}</p>`:''}
    ${!section.live.length&&!section.prepared.length?'<p>No generated player content marked. Confirm the inventory before answering.</p>':''}
    <p>Check this wording before sharing. The private report also keeps sources, rights and cost notes.</p>
    ${section.cost?`<details><summary>Private usage estimate</summary>
      <p>${section.cost.requests.toLocaleString('en-US')} requests on a busy day at the price you entered. Estimated cost $${section.cost.cost} against a daily budget of $${e(draft.budget)}. No service cap is applied.</p>
    </details>`:''}
    <h3>Build and installation</h3>
    ${proof?`<p>${e(proof.info.label)} · ${e(proof.info.platform)} · ${proof.info.files} files<br>Launch <code>${e(proof.info.launcher||'To confirm')}</code></p>`:''}
    <p>${receipt?`${currentInstall?'Recorded match':'Earlier match'} · ${receipt.files} reviewed files on ${e(receipt.checkedAt)}`:
      'Use the SteamPipe kit to check a local installation. Then save this review again.'}</p>
    ${available?`<p>Also test a clean install, packed content, playability and the store promise.</p>
      <a href="${path.split('/marketing/')[0]}#revision-${e(draft.revision)}">Open the reviewed build</a>`:''}
    ${demo?`<h3>Demo file check</h3>
      <p>${demo.unplanned.length} unplanned · ${demo.missing.length} missing · ${demo.blocked.length} matching excluded terms</p>
      ${fileList('Unplanned',demo.unplanned)}${fileList('Missing',demo.missing)}${fileList('Check these names',demo.blocked)}
      ${fileList('Inspect packed content separately',demo.packs)}
      ${fileList('All reviewed files',files.map(f=>f.path))}
      <details data-audit><summary>Compare a local demo folder</summary>
        <p>Select the folder that contains the reviewed files. Names stay on this device. The browser compares paths, sizes and supported hashes. Hidden paths may be omitted and shortcuts may be followed. Choose an isolated folder you control. Check inside packs separately.</p>
        <p class="sr-picker-tip">If the folder chooser stays closed, turn the phone sideways or try a larger window on the computer with the demo.</p>
        <label>Demo folder<input type="file" webkitdirectory multiple data-folder></label>
        <output data-audit-result role="status"></output>
      </details>`:''}
    <h3>Playtest log</h3>
    <p>Observations belong to this review. Recheck after changing a build or store promise.</p>
    ${latest&&currentInstall?`<form data-session>
      <label>Test<select name="type">${tests(draft).map(t=>`<option value="${t}">${attempts[t]}</option>`).join('')}</select></label>
      <p data-recipe></p>
      <label>What happened?<textarea name="note" maxlength="1200" required rows="3"></textarea></label>
      <label>My result<select required name="outcome"><option value="">Choose result</option><option value="blocked">Blocked</option><option value="fail">Failed</option><option value="pass">Passed on this attempt</option></select></label>
      <div class="sr-row"><button class="quiet">Record observation</button><button type="reset" class="quiet">Clear entry</button></div>
      <output role="status"></output>
    </form>`:'<p>Record a test on the latest saved review with a matching local installation.</p>'}
    ${notes.map(n=>`<details><summary>${e(attempts[n.type])} · ${e(n.outcome)} · ${e(n.created.slice(0,10))}</summary><p>${e(n.note)}</p></details>`).join('')}
  </section>`;
}

export function steamReviewContent({project,path,saved,builds,history},e){
  const latest=!saved||saved.latest;
  const draft=saved?.draft??{kind:'demo',items:[]};
  const props=names=>names.map(k=>{
    const cap=caps[k]??600,attrs=`name="${k}" maxlength="${cap}"`;
    const lines=k==='allow'?6:cap>=600?3:0;
    return `<label>${labels[k]}${lines?`<textarea rows="${lines}" ${attrs}>${e(draft[k])}</textarea>`:
      `<input ${attrs} value="${e(draft[k])}" ${cap<21?'inputmode="decimal"':''}>`}</label>`;
  }).join('');
  const data={items:draft.items,id:saved?.id??'',digest:saved?.digest,prior:saved?.notes.length??0,
    files:saved?.demo?saved.files:[]};
  const editor=`<form data-review-form autocomplete="off">
    <section data-pane="idea">
      <h2>What will a player remember?</h2>
      <p>Describe one feeling and three connected actions someone can try. Give a tester the controls and see which parts they remember.</p>
      ${!saved?'<button type="button" class="quiet" data-example>Try a fictional example</button>':''}
      ${props(['feeling','one','two','three','promise','history','assets'])}
    </section>
    <section data-pane="inventory">
      <h2>Where did the content come from?</h2>
      <p>Group assets with the same origin and permission. Consider voices, subtitles, translated text, music, artwork and NPC replies. Separate internal development tools from output a player receives.</p>
      <div data-items></div>
      <button class="quiet" type="button" data-add>Add a content group</button>
      <template data-item>
        <fieldset><legend></legend><label>Use<select data-field="mode">
          ${Object.entries(modes).map(([k,name])=>`<option value="${k}">${name}</option>`).join('')}
        </select></label>
        ${Object.entries(fields).map(([k,name])=>`<label data-part="${k}">${name}<textarea rows="${k==='description'?3:2}" maxlength="600" data-field="${k}"></textarea></label>`).join('')}
        <button type="button" class="quiet" data-remove>Remove group</button></fieldset>
      </template>
      <fieldset data-runtime><legend>Generation during play</legend>
        <p>Try an unsafe request and inspect the reply, report route and fallback. Plan how play continues if the service stops or the budget runs out.</p>
        ${props(['guardrails','report','fallback'])}
        <p>Model a busy day using your own rates and limits. This does not set a service cap or include other costs.</p>
        <div class="sr-pairs">${props(['users','limit','price','budget'])}</div>
        <output data-cost role="status"></output>
      </fieldset>
    </section>
    <section data-pane="target">
      <h2>Which build will they get?</h2>
      <p>Work on one depot at a time. Leave unknowns blank. Each revision needs its own install evidence and playtest.</p>
      <label>Product<select name="kind"><option value="demo">Demo</option><option value="full" ${draft.kind==='full'?'selected':''}>Full game</option></select></label>
      <label>Accepted build<select name="revision">
        <option value="">Still planning</option>
        ${saved?.proof&&!saved.available?`<option selected disabled value="${e(draft.revision)}">Unavailable · choose a different build</option>`:''}
        ${builds.map(b=>`<option value="${e(b.id)}" ${b.id===draft.revision?'selected':''}>${e(b.label)} · ${e(b.platform)}</option>`).join('')}
      </select></label>
      <div class="sr-pairs">${props(['appId','packageId','depotId','buildId','branch','manifest'])}</div>
      <fieldset data-demo><legend>Limit the demo</legend>
        <p>List the intended relative paths exactly, one per line, with / between folders. List file name fragments to exclude, such as an unreleased chapter. Record how you checked inside archives and game data.</p>
        ${props(['allow','exclude','inside'])}
      </fieldset>
    </section>
    <div class="sr-row"><button class="action" data-commit>Save private review</button>
      <button class="quiet" type="button" data-next>Next</button>
    </div>
    <output data-status role="status"></output>
  </form>`;
  return `<section class="steam-review" data-steam-review data-path="${path}">
    <header class="stage-heading">
      <a class="back" href="${path.slice(0,-7)}">← SteamPipe kit</a>
      <h1>Steam review</h1><p>${e(project.title)} · Private rehearsal</p>
    </header>
    <div class="sr-main">
      <div>
        ${latest?`<nav class="sr-tabs" aria-label="Review steps">
          <button data-step="idea">Promise</button><button data-step="inventory">Content</button><button data-step="target">Build</button>
          ${saved?'<button data-step="record">Review</button>':''}
        </nav>${editor}`:`<a href="${path}">Edit the latest review</a>`}
        ${saved?`<section data-pane="record">${evidence(saved,path,e)}</section>`:''}
      </div>
      <aside>
        <h3>Before you submit</h3>
        <p>Save what you know. Check the AI draft, choose a build and verify its files. Keep a separate record of what happened in play.</p>
        <p>Keep passwords, keys, player data and unreleased scripts out of this record.</p>
        <a href="${path.slice(0,-7)}#install-checks">Check an installation</a>
        <a target="_blank" rel="noopener noreferrer" href="https://partner.steamgames.com/doc/store/application/demos">Steamworks demo guide</a>
        <a target="_blank" rel="noopener noreferrer" href="https://partner.steamgames.com/doc/store/testing">Testing on Steam</a>
        ${history.length?`<h3>Saved reviews</h3>${history.map(v=>`<a href="${path}/${v.id}" ${v.id===saved?.id?'aria-current="page"':''}>Review ${v.version} · ${e(v.created.slice(0,10))}</a>`).join('')}`:''}
      </aside>
    </div>
    <script type="application/json" data-seed>${JSON.stringify(data).replaceAll('<','\\u003c')}</script>
    <script type="module" src="/steam-review/client.mjs"></script>
  </section>`;
}
