import { methods,roles,recipes,shapes } from './plan.mjs';
import { rates } from '../moves/path.mjs';
import {scriptHref} from '../screenplay/shots.mjs';
import { assetCodes } from './codes.mjs';

const option=(value,label,pick,e)=>`<option value="${e(String(value))}"${pick===value?' selected':''}>${e(label)}</option>`;
const options=(items,pick,e)=>Object.entries(items).map(([k,v])=>option(k,v,pick,e)).join('');
function startingRows(view) {
  if(view.saved||view.starter)return (view.saved??view.starter).rows;
  const rows=[];
  if(view.move){
    for(const kind of ['guide','scene']){
      const file=view.pins.find(item=>item.camera===view.move&&item.output===kind);
      if(file)rows.push({role:kind==='guide'?'camera':'scene',version:file.id,
        cue:kind==='guide'?'Match only the lens movement and timing. Ignore the stand-in.':'Use MoveCamera for the frame and timing.'});
    }
    if(view.motion.spec.actor!=='none')rows.push({role:'prop',proxy:true,version:'',cue:''});
  }
  const still=view.shot?.still?.id;
  if(still&&view.pins.some(item=>item.id===still))rows.push({role:'opening',version:still,cue:'Match the composition of the opening frame.'});
  return rows;
}
const displaySize=size=>size>=1048576?(size/1048576).toFixed(1)+' MB':Math.ceil(size/1024)+' KB';
function thumbnail({file,role},e) {
  if(!file?.pinned)return '<span class="sr-standby">Missing</span>';
  const url=`/studio/library/assets/${file.asset}/versions/${file.id}/preview`;
  const alt=e(roles[role][0]);
  if(file.preview?.startsWith('image/'))return `<img loading="lazy" src="${url}" alt="${alt}">`;
  if(file.preview?.startsWith('video/'))return `<video preload="metadata" controls playsinline aria-label="${alt}" src="${url}"></video>`;
  if(file.preview?.startsWith('audio/'))return `<audio preload="none" controls aria-label="${alt}" src="${url}"></audio>`;
  return `<span class="sr-standby">${e(file.extension.toUpperCase())}</span>`;
}
function differences(set,previous,e) {
  if(!previous)return '';
  const changes=[];
  for(const [k,name] of Object.entries({title:'Title',method:'Production',action:'Action',keep:'Continuity',avoid:'Exclusions',
    shape:'Frame shape',fps:'Frame rate',frames:'Duration',move:'Camera'}))if(set[k]!==previous[k])changes.push(name);
  for(let i=0;i<Math.max(previous.rows.length,set.rows.length);i++){
    const before=previous.rows[i],after=set.rows[i];
    if(JSON.stringify(before)===JSON.stringify(after))continue;
    const old=after?.version&&previous.rows.findIndex(r=>r.version===after.version);
    changes.push(`${i+1} · ${!before?'Added':!after?'Removed':old>=0&&after.version&&old!==i?'Moved from '+(old+1):
      before.version!==after.version?'File changed':before.role!==after.role?'Role changed':before.entry!==after.entry?'Register entry changed':
      before.proxy!==after.proxy?'Stand-in changed':before.cue!==after.cue?'Direction changed':'Timing changed'}`);
  }
  return `<details data-changes><summary>Changes since v${previous.version} · ${changes.length}</summary>
    <p>${changes.map(e).join(' · ')||'Same direction and references.'}</p></details>`;
}
function review({base,root,saved:s,previous,canCheck,linked=[]},e) {
  const path=base+'/'+s.id;
  const current=s.clearance&&!s.issues.length;
  const signature=`<input type="hidden" name="check" value="${s.check}">`;
  const list=s.items.map(item=>{
    const {file:f,index,version,proxy,cue,tag,role,start,end}=item;
    return `<li><div class="sr-sample">${thumbnail(item,e)}</div>
      <div><span class="sr-meta">${String(index).padStart(2,'0')} · ${tag||'Local'}${start!==null?' · '+start+'–'+end+'f':''}</span>
      <h3>${e(roles[role][0])}${proxy&&s.motion&&s.motion.spec.actor!=='none'?' · replaces '+e(s.motion.spec.actor):''}</h3>
      <p>${e(cue)||'Add a direction.'}</p>
      ${item.entry?`<a href="${root}/content/register/${item.entry}#selected">${e(item.code)} · v${item.revision}</a>`:''}
      ${f?`<details><summary>${e(f.title)} · ${e(f.label)}${f.pinned?'':' · Unpinned'}</summary>
        <p>${e(item.credit)||'Missing credit'} · ${e(item.rights)||'Missing usage rights'}</p>
        <a href="/studio/library/assets/${f.asset}#version-${version}">${f.pinned?'Open in Library':'Pin this version again'}</a> · ${displaySize(f.size)}</details>`:''}</div></li>`;
  }).join('');
  return `<section class="sr-check" id="review">
    <div class="sr-row"><div><span class="sr-meta">Version ${s.version} · ${s.frames} frames · ${s.fps} fps · ${shapes[s.shape]}</span>
      <h2>${e(s.title)}</h2><p>${e(methods[s.method])}${s.motion?` · <a href="${root}/content/moves/${s.move}">${e(s.motion.title)} v${s.motion.version}</a>`:''}</p></div>
      <a href="#ref-work" class="quiet" data-edit-set>Edit this set</a></div>
    ${differences(s,previous,e)}
    <div class="sr-columns"><div>
      <ol class="sr-sheet">${list}</ol>
      ${!list?'<p>The set is empty. Choose a file or add a template to get started.</p>':''}
    </div><div class="sr-side">
      <h3>Shot direction</h3><p class="sr-script" data-direction>${e(s.script)}</p>
      ${linked.length?`<div class="sr-rules"><h4>Directing rules</h4>
        ${linked.map(r=>`<a href="${root}/decisions?saved=${r.id}#decision-${r.id}">${e(r.title)}
          · ${r.field==='avoid'?'exclude':r.field}${r.current?'':' · Superseded'}</a>`).join('')}</div>`:''}
      <div data-saved-actions>
        <a data-discuss href="${root}/canvas?referenceSet=${s.id}">Review with the crew →</a>
        ${s.anchor?`<p><a href="${root}/content/takes/${s.anchor.board}/${s.anchor.version}/${s.anchor.shot}?reference=${s.id}#log">Log a take with this set →</a></p>`:''}
        ${s.issues.length?`<div class="sr-hold"><strong>Before review</strong><ul>${s.issues.map(issue=>'<li>'+e(issue)+'</li>').join('')}</ul>
          <a href="#ref-work" data-fix-set>Resolve in editor</a></div>`:
          `<button type="button" data-copy-direction class="quiet">Copy direction</button> <small role="status" data-copy-status></small>
          <p>Numbering starts at 1 for each media type. Attach files in this order if you use a reference tool. Check its limits and permissions first. Supporting files stay local.</p>`}
        ${!canCheck?'<p>This host needs a managed Library to verify the files.</p>':
          !s.clearance&&!s.issues.length?`<form method="post" action="${path}/review" class="sr-review">${signature}
            <label><input type="checkbox" name="reviewed" value="yes" required> I checked the order, directions and stand-ins.</label>
            <label><input type="checkbox" name="rights" value="yes" required> I can use every file and credit in this local project.</label>
            ${s.performance?'<label><input type="checkbox" name="performance" value="yes" required> I have permission for any likeness, performance or voice included.</label>':''}
            <button class="action">Approve for local use</button>
          </form>`:
          current?`<a class="action" data-download href="${path}/download" download>Download shot · ${displaySize(s.total)} + notes</a>`:''}
        ${s.clearance?`<form method="post" action="${path}/withdraw">${signature}<p>Reviewed for local use · ${s.clearance.at.slice(0,10)}</p>
          <button class="quiet">Withdraw approval</button></form>`:''}
        <p class="sr-disclosure">The private ZIP includes the numbered originals, credits, rights, shot direction and any camera path. Check embedded metadata before sharing. Approval sends nothing to a provider.</p>
      </div><p data-unsaved hidden>New edits are pending. Save a version or undo the edits before using the reviewed set.</p>
    </div></div></section>`;
}
export function fileChoices(view) {
  // The on-page picker only needs the project pins. No full paths or provider URLs.
  return view.pins.map(({id,asset,title,label,preview,kind,credit,rights,extension,pinned,camera})=>
    ({id,asset,title,label,preview,kind,credit,rights,extension,pinned,camera}));
}

export function referencePage(view,e) {
  const {project,base,root,anchor,board,shot,placement,motion,saved,starter,next,history,related,sets}=view;
  const data=saved??starter??{};
  const action=data.action??shot?.picture??'';
  const spec=motion?.spec??data;
  const title=data.title??shot?.title??motion?.title??'';
  const older=saved&&history[0].id!==saved.id;
  const boardCodes=shot?[['Picture',assetCodes(shot.picture??'')],['Sound',assetCodes(shot.notes??'')]]:[];
  const config={id:next,boardCodes,linked:view.linked??[],parent:older?null:saved?.id??null,anchor,rows:startingRows(view),focus:starter?.restored?.position,choices:view.choices,pins:fileChoices(view),register:view.register??[]};
  const query=anchor?'board='+anchor.board+'&amp;version='+anchor.version+'&amp;shot='+anchor.shot:'';
  const buttons=(items,copy=false)=>items.map(row=>`<a class="sr-set" href="${base}${copy?'?'+query+'&amp;copy=':'/'}${row.id}">
    ${copy?'Copy ':''}${e(row.title)} <span>v${row.version}${row.cleared?' · Reviewed':''}</span></a>`).join('');
  const optionsFor=(items,pick)=>items.map(n=>option(n,String(n),pick,e)).join('');
  return `<div class="sr" data-references>
    <div class="sr-row"><div><a class="back" href="${root}/content">← ${e(project.title)} · Content Studio</a>
    <h1>Shot references</h1></div>
    <div class="sr-links"><a href="${root}/content/register">Asset register</a><a href="#sets">Saved sets</a><a href="${root}/content/moves">Camera moves</a>
    <a href="/studio/library" target="_blank" rel="noopener">Library ↗</a></div></div>
    ${anchor?`<div class="sr-origin"><a href="${root}/content/storyboards/${anchor.board}/${anchor.version}#shot-${anchor.shot}">${e(board.title)} v${board.version} · Shot ${placement} · ${e(shot.title)}</a>
      <a href="${root}/bible/check?medium=film&amp;target=board/${anchor.board}/${anchor.version}/${anchor.shot}">Check continuity</a>
      <a href="${root}/content/matches/${anchor.board}/${anchor.version}${saved?'?use='+saved.id:''}">Match shots</a></div>`:''}
    ${saved?`<nav class="sr-history" aria-label="Saved versions">${history.map(row=>`<a href="${base}/${row.id}"${row.id===saved.id?' aria-current="page"':''}>v${row.version}</a>`).join('')}
      <a href="${base}${query?'?'+query:''}">New set</a></nav>`:''}
    ${!saved&&related.length?`<details ${anchor?'open':''}><summary>${anchor?'Sets for this shot':'Recent sets'} · ${related.length}</summary>${buttons(related.slice(0,4))}</details>`:''}
    ${saved?review(view,e):''}
    <details id="ref-work" ${!saved?'open':''}><summary>${older?'Start a separate copy':saved?'Edit a new version':'Build a reference set'}</summary>
    ${older?'<p>This is an older version. Saving starts a separate set.</p>':''}
    ${starter?.restored?`<p data-match-copy>Unsaved copy. Using <a href="${base}/${starter.restored.from}#review">${e(starter.restored.code)} · v${starter.restored.revision}</a>
      and its cue from the earlier shot in slot ${starter.restored.position+1}. Check what to keep from the previous cue here.</p>
      <blockquote dir="auto">${e(starter.restored.old)}</blockquote><p>Check the action and timing. Previous approvals stay with the original sets.</p>`:
      starter?'<p>Using a copy. Review the directions, files and timing for this shot.</p>':''}
    <noscript>Enable JavaScript to compose and reorder shot references. You can still review saved versions here.</noscript>
    <form action="${base}" method="post" data-ref-editor="${e(JSON.stringify(config))}" hidden>
      <div class="sr-compose">
      <div class="sr-context">
        <label>Shot title<input name="title" maxlength="80" required placeholder="Signal on the pier" value="${e(title)}"></label>
        <label>Action<textarea name="action" maxlength="1000" required rows="3" placeholder="The pilot lifts a red lamp as the ferry passes.">${e(action)}</textarea></label>
        <label>Production<select name="method">${options(methods,data.method??(project.media==='game'?'game':'planning'),e)}</select></label>
        <label>Camera path<select name="move"><option value="">Set timing here</option>
        ${view.choices.map(m=>option(m.id,m.title+' · v'+m.version,view.move,e)).join('')}</select></label>
        <div class="sr-sizes">
          <label>Frames<input name="frames" type="number" min="1" max="36000" required value="${spec.frames??144}"></label>
          <label>FPS<select name="fps">${optionsFor(rates,spec.fps??24)}</select></label>
          <label>Format<select name="shape">${options(shapes,spec.shape??(board?.format==='portrait'?'tall':'wide'),e)}</select></label>
        </div><small data-duration></small>
        <details ${data.keep||data.avoid?'open':''}><summary>Continuity &amp; exclusions</summary>
          <label>Keep<textarea name="keep" rows="2" maxlength="600" placeholder="Scar on her left cheek. Pier lights behind her.">${e(data.keep??'')}</textarea></label>
          <label>Exclude<textarea name="avoid" rows="2" maxlength="480" placeholder="Leave out the crowd and lettering.">${e(data.avoid??'')}</textarea></label>
        </details>
        <details data-sr-rules ${view.linked?.length?'open':''}><summary>Directing rules</summary>
          <div class="sr-rules">
            <small>Choose a direction from an accepted project decision. The words you add go into the shot package. The title, reason and source stay private.</small>
            <div data-rules-in-use></div>
            <label>Search by title or direction<input type="search" maxlength="240" data-rule-term placeholder="Costume, lighting, camera…"></label>
            <div class="sr-row"><button type="button" class="quiet" data-rule-search>Find rules</button>
              <a href="${root}/decisions" target="_blank" rel="noopener">Project decisions ↗</a></div>
            <small role="status" data-rule-status></small>
            <div hidden data-rule-choices>
              <label>Accepted direction<select data-rule-pick></select></label>
              <p data-rule-preview dir="auto"></p>
              <div class="sr-row"><label>Add to<select data-rule-field>
                <option value="keep">Keep</option><option value="action">Action</option><option value="avoid">Exclude</option>
              </select></label><button type="button" class="quiet" data-rule-add>Add direction</button></div>
              <small role="status" data-rule-hint></small>
            </div>
          </div>
        </details>
      </div>
      <div class="sr-workspace">
        <div class="sr-row"><h2>Reference order</h2><button type="button" class="quiet" data-add>Add reference</button></div>
        <details class="sr-mentions" data-reg-mentions>
          <summary>Find codes in this shot</summary>
          <p>Use codes like WD01-2 or VO03 v2 in a picture or sound cue. Check the variant and voice before adding. Codes in Action and Keep stay in your exported directions.</p>
          ${view.script?`<div data-reg-scene>
            <a href="${scriptHref(root,view.script)}" target="_blank" rel="noopener">Screenplay v${view.script.version} · Scene ${view.script.position+1} ↗</a>
            ${view.script.current?`<p>Check the heading and selected lines for this board, or check the whole scene’s private direction notes. Only codes appear here.</p>
            <button type="button" data-source-codes="script">Check script excerpt</button>
            <button type="button" data-source-codes="notes">Check private notes</button>
            <p role="status"></p>`:'<p>The earlier script or chapter choice has changed. Reopen the current production board to bring in its codes.</p>'}
          </div>`:''}
          <div data-reg-candidates></div>
        </details>
        <div class="sr-register">
          <label>From asset register<select data-reg-picker><option value="">Choose a code and variant</option></select></label>
          <button type="button" class="quiet" data-reg-add disabled>Add to shot</button>
          <a href="${root}/content/register" target="_blank" rel="noopener">Manage assets ↗</a>
        </div>
        <small data-reg-hint></small>
        <div data-ref-strip class="sr-strip" role="group" aria-label="Reference order"></div>
        <div data-empty class="sr-empty">
          <h3>What belongs in this shot?</h3>
          <p>Pick a file for each part. You can save empty slots and fill them later.</p>
          <div class="sr-recipes">${Object.entries(recipes).map(([key,[name,types]])=>`<button type="button" data-recipe="${key}"><strong>${e(name)}</strong>
            <small>${types.map(t=>e(roles[t][0])).join(' · ')}</small></button>`).join('')}</div>
        </div>
        <fieldset data-slot hidden>
          <div class="sr-row"><strong data-position></strong>
            <div class="sr-buttons"><button type="button" data-row="up" aria-label="Move earlier">←</button>
            <button type="button" data-row="down" aria-label="Move later">→</button>
            <button type="button" data-row="remove">Remove</button></div></div>
          <div class="sr-split">
            <div class="sr-focus"><div data-sample></div><button class="quiet" type="button" data-pick-file>Choose file</button>
              <button type="button" data-unlink hidden>Clear file</button></div>
            <div><label>What it controls<select name="role">${Object.entries(roles).map(([k,[label]])=>option(k,label,'',e)).join('')}</select></label>
            <label>Direction<textarea name="cue" maxlength="320" rows="3"></textarea></label>
            <label data-replaces hidden><input type="checkbox" name="proxy"> <span></span></label>
            <details data-timed><summary>Use for certain frames</summary><div class="sr-split">
              <label>First<input name="start" type="number" min="0"></label><label>Last<input name="end" type="number" min="0"></label>
            </div><small>Start at 0. Include both frames. Clear both fields to use the full shot.</small></details></div>
          </div><p data-credit></p>
          <label hidden>Credit for this use<input name="credit" maxlength="200" placeholder="Who should be credited?"></label>
          <label hidden>Usage rights for this version<input name="rightsNote" maxlength="400" placeholder="What does the permission cover?"></label>
        </fieldset>
        <div class="sr-review-line"><small data-hints></small><button type="button" hidden data-undo>Undo removal</button></div>
        <div class="sr-row sr-save"><span role="status" data-ref-status></span>
          <button class="action" type="submit">${saved&&!older?'Save next version':'Save reference set'}</button></div>
      </div></div>
    </form></details>
    <details id="sets"><summary>Saved sets · ${related.length}</summary>
      ${buttons(related)||'<p>Save a set to return to this order and direction.</p>'}
      ${anchor&&sets.length?`<h3>Copy from this project</h3>${buttons(sets,true)}`:''}</details>
    <dialog class="sr-picker" aria-labelledby="sr-choice"><div class="sr-row"><h2 id="sr-choice">Choose a file</h2>
      <button type="button" data-close-picker>Close</button></div>
      <label>Find a project pin<input type="search" autocomplete="off" data-ref-filter></label>
      <div data-pick-list></div><p data-pick-hint></p>
      <a href="/studio/library" target="_blank" rel="noopener">Pin a file in Library ↗</a>
      <button type="button" data-reload-pins>Refresh pins</button></dialog>
    <script type="module" src="/references/editor.js"></script>
  </div>`;
}
