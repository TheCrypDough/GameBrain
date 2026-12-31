import {randomUUID} from 'node:crypto';
import {canConsultSpecialists,findSpecialist} from '../specialist-roster.mjs';
import {clientName} from '../subscriptions/page.mjs';
import {playerBody} from './detail-player.mjs';
import {detailTeam,proposedLines} from './detail-review.mjs';

import {framingBrief,suggestedFraming} from './framing-review.mjs';

export function writingRoom(store,runner,p,id,token){
  return room(store,runner,p,id,token,'detail',detailTeam(store.library.playable.source(p,id)));
}

export function cameraRoom(store,runner,p,id,token){
  return room(store,runner,p,id,token,'framing',framingBrief(store.library.reframes.source(p,id)));
}

function room(store,runner,p,id,token,kind,draft){
  const scope=store.missions.scope(p);
  const access=canConsultSpecialists(scope)&&typeof runner?.validateTask==='function'&&
    (runner.specialistTextConfigured??runner.localTextConfigured)!==false;
  const project='/studio/projects/'+p;
  return {project,id,token,subject:kind+'.'+id,draft,
    access:access?{scope:scope.id,auto:scope.mode==='yolo',request:randomUUID()}:null};
}

export function teamReplies(details,p,id,token,record){
  const post=details.discussion(p,id,token);
  if(!post)return {post:null};
  return {post:{...post,replies:post.replies.map(row=>{
    const {provider,model}=row.reply_service?JSON.parse(row.reply_service):{};
    const service=clientName(provider);
    return {author:row.author,body:row.body,...record?{framing:suggestedFraming(row,record)}:{copy:proposedLines(row)},
      ...(service&&model?{via:service+' · '+model}:{})};
  })}};
}

export function writingTeam({project,id,token,subject,draft,access},e){
  const framing=subject.startsWith('framing.');
  const link=project+'/canvas?studioWork='+subject;
  const invitation=framing?'':`      <label class="dt-consent"><input type="checkbox" data-line-words> Include the three saved lines from v${draft.version} for selected writers</label>
      <div data-line-lock hidden><label>Words to keep
        <input type="text" maxlength="112" data-line-terms autocomplete="off" data-original="${e(JSON.stringify(draft.selectedParts.playable.original))}" aria-describedby="dt-protect"></label>
        <small id="dt-protect">Optional. Choose up to three words or phrases from your saved lines, separated by commas. The new lines must include each one. Check the meaning when you try them.</small>
        <p data-line-problem role="status"></p>
      </div>`;
  const invite=`<p>${e(draft.disclosure)}</p>
    <a href="${link}" target="_blank" rel="noopener">Review questions and models in Canvas ↗</a>
    ${access?`<form data-line-ask action="${project}/canvas" method="post">
      <input type="hidden" name="scopeId" value="${access.scope}">
      <input type="hidden" name="askTeam" value="yes">
      <input type="hidden" name="studioWork" value="${subject}">
      <input type="hidden" name="id" value="${access.request}">
      <fieldset><legend>Choose your team</legend>
        ${draft.crew.map(role=>`<label>
          <input type="checkbox" data-line-seat${!framing&&draft.selectedParts.playable.writers.includes(role)?' data-line-writer':''}
            name="role-${role}" value="yes" checked>
          <span><b>${e(findSpecialist(role).name)}</b> ${e(draft.parts.asks[role].split(' · ')[1])}</span>
        </label>`).join('')}
      </fieldset>
      ${invitation}
      <details><summary>Review the full question</summary>
        <p data-line-basic>${e(draft.question)}</p>
        ${framing?'':`<p data-line-writing hidden>${e(draft.direction)}</p>`}
      </details>
      <button type="submit" class="action" data-line-send disabled>${access.auto?'Start mission · YOLO':'Draft mission'}</button>
      <p data-line-sent role="status"></p><button class="quiet" type="button" data-line-again hidden>Prepare another question</button>
    </form>`:`<p>Connect your team and allow Plan conversations for specialists to ask them here.</p>`}`;
  const actions=framing?`
        <div class="dt-thread" data-line-alternative hidden>
          <button type="button" data-line-apply class="action">Compare on my shot</button>
        </div>`:`
        <div data-line-alternative hidden>
          ${['Prompt','Found','Passed by'].map((label,i)=>`<div class="dt-suggestion">
            <span><b>${label}</b><span data-line-text></span></span>
            <button class="quiet" type="button" data-line-take="${i}" aria-label="Try the proposed ${label} line in the editor">Use line</button>
          </div>`).join('')}
          <div class="dt-thread">
            <button class="action" type="button" data-line-play>Try both endings</button>
            <button class="quiet" type="button" data-line-all>Use all three lines</button>
          </div>
        </div>`;
  const footer=framing?'':`
    <div data-line-test hidden>${playerBody}</div>
    <div class="dt-thread" data-line-used hidden>
      <p role="status">Staged in your editor. Save a version to keep it.</p>
      <button class="quiet" type="button" data-line-revert>Undo wording</button>
      <button class="quiet" type="button" data-line-read>Review my draft</button>
    </div>`;
  const team=framing?'camera-team':'writing-team';
  return `<details class="dt-team" id="${team}" data-line-team data-token="${e(token??'')}" data-project="${project}"
    data-endpoint="${project}/content/${framing?'reframe':'details'}/${id}/crew"${token?' open':''}>
    <summary>${framing?'Camera crew':'Writing room'} · Saved v${draft.version}<span data-line-total></span></summary>
    <p>${framing?'Try the crew’s framing on your current path. For feedback on a new take, save and open that version.':'Ask about this version, then try a reply on the current path. To discuss newer changes, save and open that version first.'}</p>
    <details data-line-invite><summary>Ask the team</summary>${invite}</details>
    <div class="dt-thread">
      <a data-line-mission hidden target="_blank" rel="noopener">Open mission ↗</a>
      <button class="quiet" type="button" data-line-update>Check for replies</button>
      <button class="quiet" type="button" data-line-older hidden>Previous discussion</button>
      <button class="quiet" type="button" data-line-newer hidden>Next discussion</button>
    </div>
    <p data-line-status role="status"></p>
    <details data-line-post hidden><summary>Saved question</summary><p data-line-original></p></details>
    <div class="dt-letters" data-line-answers hidden>
      <div data-line-people role="group" aria-label="Replies"></div>
      <section data-line-card>
        <h3 data-line-who></h3>
        <small data-line-via></small>
        <p data-line-message></p>
        ${actions}
      </section>
    </div>
    ${footer}
  </details>`;
}
