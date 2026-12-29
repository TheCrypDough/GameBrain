import {sourceLink} from './handoff-page.mjs';
import {localDefaultName,specialistModelName} from '../subscriptions/page.mjs';
import {directionCue} from './direction-cues.mjs';
import {sourceKey} from './handoff.mjs';

function compare(options,index,brief,part,base,e){
  if(!options.length)return '';
  const group='reply-'+index;
  const choice=(value,label)=>`<label class="ho-option">
    <input disabled type="radio" name="${group}" data-ho-choice="${index}" value="${e(value)}"${value?'':' checked'} autocomplete="off">
    <span>${e(label)}</span></label>`;
  return `<fieldset class="ho-options"><legend>Choose one answer for ${e(part.label)}</legend>
    ${choice('','Keep the original')}
    ${Array.from(Map.groupBy(options,p=>p.replaces.workflow),([,fields])=>{
      const first=fields[0];
      return `<section>
        <div class="ws-line"><h4>Revision v${first.replaces.version}</h4>
          ${sourceLink(first,base,e,'Read full reply',true)}</div>
        ${fields.map(option=>{
          const cue=directionCue(brief,option.value);
          return `<div class="ho-choice">
            ${choice(sourceKey(option),option.label)}
            <p dir="auto" class="ws-pre">${e(option.value)}</p>
            ${cue?`<p class="ho-cue">${e(cue)}</p>`:''}
          </div>`;
        }).join('')}
      </section>`;
    }).join('')}
    </fieldset>`;
}

function source({position,workflow,brief,part,options},index,base,e){
  const cue=!part.fixed&&directionCue(brief,part.value);
  return `<li class="ho-part" data-ho-part="${index}">
    <p class="ws-kicker">Step ${position} · ${e(part.author)}</p>
    <h3>${e(part.label)} · ${part.fixed?'Creator wording':'Agent proposal'}</h3>
    <p class="ws-pre" dir="auto" data-ho-text>${e(part.value)}</p>
    ${cue?`<p class="ho-cue" data-ho-cue>${e(cue)}</p>`:''}
    <details><summary>Their original request</summary><p dir="auto" class="ws-pre">${e(brief)}</p></details>
    <div class="ws-line">${sourceLink(part,base,e,'Source reply',true)}
      <a href="${base}/workspace/${workflow}" target="_blank" rel="noopener">Assignment ↗</a>
      ${part.fixed?'':`<button disabled type="button" data-ho-select="${index}">${options.length?'Revise the original again':'Ask for a revision'}</button>`}
    </div>
    ${compare(options,index,brief,part,base,e)}
  </li>`;
}

function recipient({role,name,model,defaultModel,online},base,e){
  return `<li><a href="${base}/team/${e(role)}">${e(name)}</a>
    <span>${e(model?specialistModelName(model):localDefaultName(defaultModel))}${online?' · connected account':''}</span></li>`;
}

export function reviewHandoff(view,base,e){
  const {id,stamp,lineup,position,title,question,fields,prior,people,mode,method,limit}=view;
  const automatic=mode==='yolo';
  const options=fields.flatMap(({position,part},index)=>part.fixed?[]:
    [`<option value="${index}">${position} · ${e(part.author)} · ${e(part.label)}</option>`]);
  return `<section class="ln-view ho-view" data-ho-review="${id}" data-ho-stamp="${stamp}" data-ho-lineup="${lineup}">
    <nav class="ws-line"><a href="?room=${lineup}">← Producer room</a>
      <a href="?replies=${lineup}">Crew replies</a></nav>
    <p class="ws-kicker">Waiting for your review · Step ${position}</p>
    <h1>${e(title)}</h1>
    <p class="ws-pre" dir="auto">${e(view.brief)}</p>
    <div class="ho-grid">
      <div>
        <h2>What will go forward</h2>
        <ol>${fields.map((field,i)=>source(field,i,base,e)).join('')}</ol>
      </div>
      <div>
        <h2>Who receives it</h2>
        <p class="ws-caption">${method==='ordered'?'The lead goes first. The team works in order.':'Each person receives a separate assignment.'}</p>
        <ul class="ho-team">${people.map(member=>recipient(member,base,e)).join('')}</ul>
        <p role="status" data-ho-status>${fields.some(f=>f.options.length)?'Keeping the original answers. Choose a returned field to replace one.':''}</p>
        <details><summary>Review the full team request</summary>
          <p class="ws-pre" dir="auto" data-ho-preview>${e(question)}</p></details>
        ${prior.length?`<details class="ho-cue"><summary>Revision requests · ${prior.length}</summary>
          <p>The 10 most recent requests appear here. A completed answer is available when its latest discussion uses your original request and the same specialist and scope.</p>
          ${prior.map(r=>`<p><a href="${base}/workspace/${r.id}">${e(r.title)} · Revision request ${r.version}</a> · ${r.index===undefined?'Open to check':'Ready to compare'}</p>`).join('')}
        </details>`:''}
        <div class="ho-pass">
          <h3>${automatic?'Automatic mode':'Mission approval'}</h3>
          <p>${automatic?'Queue this step now. Permitted work can start automatically.':'Prepare a draft now. The team waits for mission approval.'}</p>
          <button type="button" disabled class="ws-run" data-ho-release>${automatic?'Queue':'Draft'} step ${position} with these answers</button>
        </div>
        ${options.length?`<form method="post" data-ho-revise hidden>
          <h2>Send it back for revision</h2>
          <label>One field to revise<select required data-ho-field>${options.join('')}</select></label>
          <p dir="auto" class="ws-pre" data-ho-selected></p>
          <label>What should change?<textarea rows="4" maxlength="${limit}" required data-ho-ask></textarea></label>
          <p class="ws-caption">The original author gets just this proposal and your request when you send the new draft. The current handoff stays on hold.</p>
          <div class="ws-line"><button type="submit" class="ws-run" data-ho-save>Save private revision request</button>
            <button type="button" data-ho-cancel>Back to review</button></div>
        </form>`:''}
        <p role="alert" data-ho-error></p>
      </div>
    </div>
  </section>`;
}
