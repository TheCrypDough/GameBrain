import { allRoles, groupsByModel, teams } from './routing.mjs';
import { isSubscription, messages, providers } from './host.mjs';
import { supportsLimits } from './limits.mjs';
import { localModelProviders } from '../local-model-options.mjs';

export const consent = 'I allow this service to receive future Plan text for the selected roles in this project, including automatic assignments.';
export const privacy = 'The service can receive questions, project briefs, design notes, decisions, relevant history, guide and reference text, and other crew replies. Its account limits, data handling and any enabled extra usage apply.';
const shortName = {codex:'ChatGPT',claude:'Claude Code',antigravity:'Google'};
const stateText = {ready:'Signed in',unchecked:'Check sign-in',account:'Check account',login:'Sign in',missing:'Client missing',off:'Off'};
export const clientName = provider => isSubscription(provider) ? providers[provider].name : undefined;

export function specialistModelName({ provider, model }) {
  if (clientName(provider)) return clientName(provider)+' · '+model;
  const throughOpenBot = provider.startsWith('openbot-');
  const type = throughOpenBot ? provider.slice('openbot-'.length) : provider;
  return `${throughOpenBot ? 'OpenBot / ' : ''}${localModelProviders[type] ?? type} · ${model}`;
}

export function localDefaultName(model){
  return model?'Local default now · '+specialistModelName(model):'Local default';
}

// This is a historical receipt. A later assignment tells us nothing about
// who answered an earlier question.
export function replyService(post,e) {
  return post.kind==='handoff'?confirmedService(post,e):'';
}
export function confirmedService({reply_service},e) {
  if (!reply_service) return '';
  const {provider,model}=JSON.parse(reply_service);
  const service=clientName(provider);
  return service && model ? `<small class="reply-service">Via ${e(service)} · <code>${e(model)}</code></small>` : '';
}

// Only the pinned choices in the draft can receive these turns. The
// directory may already point to a different model on another device.
export function draftDestinations(tasks, e) {
  const rows = [];
  for (const task of tasks) {
    if (task.action !== 'plan' || !task.input) continue;
    const route = JSON.parse(task.input)?.specialistModel;
    const service = clientName(route?.provider);
    if (service) rows.push(`<li>${e(task.specialist)} · ${e(service)} · ${e(route.model)}</li>`);
  }
  if (!rows.length) return '';
  return `<section class="crew-models" aria-label="Subscription destinations">
    <strong>Up to ${rows.length} subscription request${rows.length === 1 ? '' : 's'}</strong>
    <ul>${rows.join('')}</ul><small>Starting this draft can send project text and earlier replies to these services.
    Model changes in Studio team apply to future drafts.</small></section>`;
}

export function teamModelPanel(clients,base,e) {
  return `<div class="crew-models" data-team-models="${e(JSON.stringify(clients??{}))}" hidden>
    <details><summary></summary><ul></ul></details>
    <small data-sharing>Assigned services can receive project text and earlier replies. <a href="${base}/providers" target="_blank" rel="noopener">Check models ↗</a></small>
    <button type="button" hidden>Use updated choices</button>
  </div>`;
}

// Saved posts also have a script-free composer. Submit the opaque keys
// alongside the checkboxes. Only roles doing work count towards a change.
export function questionModels(clients,base,review,e) {
  const label=id=>{
    const client=clients?.[id];
    return client?`<small class="model-choice"> · ${e(client.service)} · ${e(client.model)}</small>`:'';
  };
  const keys=Object.entries(clients??{}).map(([id,client])=>
    `<input type="hidden" name="model-${e(id)}" value="${e(client.key)}">`).join('');
  const sharing=keys?`<p>Assigned services can receive project text and earlier replies.
    <a href="${base}/providers" target="_blank" rel="noopener">Check models ↗</a></p>`:'';
  if(!review) return {label,notice:keys+sharing};
  if(!review.members) return {label,notice:keys+`<section class="crew-models" role="alert"><strong>${e(review.message)}</strong></section>`+sharing};
  const calls=review.members.filter(id=>clients[id]);
  const choices=calls.length?`<ul>${calls.map(id=>`<li>${e(clients[id].name)}${label(id)}</li>`).join('')}</ul>`:
    '<p>No subscription requests for these roles.</p>';
  const notice=`${keys}<section class="crew-models" role="alert"><strong>${e(review.message)}</strong>
    ${choices}${sharing}<label><input type="checkbox" required> Use updated choices</label></section>`;
  return {label,notice};
}

function modelHistory(models,replies,base,e,utcTime) {
  const links=models.map(({model,digest})=>{
    const reply=replies.get(digest);
    if(!reply)return {model};
    const href=base+'/missions/'+encodeURIComponent(reply.missionId)+'#task-'+encodeURIComponent(reply.taskId);
    return {model,when:reply.answered,link:`<a href="${e(href)}" aria-label="View reply from ${e(model)}">View reply</a>`};
  });
  const last=links.filter(x=>x.link).sort((a,b)=>b.when-a.when)[0];
  const status=last?`<div class="provider-history"><strong>Last confirmed reply</strong>
      <code>${e(last.model)}</code>${utcTime(new Date(last.when).toISOString())}${last.link}</div>`:
    '<p class="muted">No confirmed reply in this project yet.</p>';
  return status+`<details><summary>Available models</summary><ul>${links.map(({model,link})=>
      `<li><code>${e(model)}</code> · ${link??'No confirmed reply'}</li>`).join('')}</ul></details>`;
}

function spanLabel(minutes) {
  const unit=minutes%1440===0?'day':minutes%60===0?'hour':'minute';
  const amount=minutes/(unit==='day'?1440:unit==='hour'?60:1);
  return amount+' '+unit+(amount===1?'':'s');
}

function allowance(client,base,e,utcTime,limits) {
  const {kind,name,inWsl,version,models}=client;
  if (kind==='claude') return `<p>Check your limits with <code>/usage</code> inside Claude Code${inWsl?' in WSL':''}.</p>`;
  const google=kind==='antigravity';
  const help=google?'Use <code>/usage</code> inside Antigravity CLI.':'Use <code>/status</code> inside Codex.';
  if (!supportsLimits(kind,version)) return '<p>'+help+'</p>';
  const summary=limits?.kind!==kind?'':
    limits.reached?`<p>Codex reports a limit has been reached. ${help} Checked ${utcTime(new Date(limits.at).toISOString())}.</p>`:
    !limits.windows.length?'<p>No plan limits returned. '+help+'</p>':
    `<div class="plan-snapshot">
      <strong>${google?'Gemini':'Codex'} limits</strong>
      ${limits.windows.map(({minutes,left,resetsAt})=>{
        const percent=left>0 && left<1?'&lt;1':left<100 && left>99?'&gt;99':Math.round(left);
        return `<div><span>${spanLabel(minutes)}</span> <strong>${percent}% left</strong>
          <meter aria-label="${spanLabel(minutes)} remaining" min="0" max="100" value="${left}"></meter>
          <span class="plan-reset">${resetsAt?'Resets '+utcTime(new Date(resetsAt).toISOString()):'Reset time unavailable'}</span></div>`;
      }).join('')}
      <small>Checked ${utcTime(new Date(limits.at).toISOString())}. Other limits may apply.</small>
    </div>`;
  return `<form method="post" class="plan-limits" action="${base}/providers/limits#client-${kind}">
      <input type="hidden" name="provider" value="${kind}">
      <input type="hidden" name="choice" value="${e(models[0].id)}">
      <button class="quiet" aria-label="Check plan limits for ${e(name)}">Check plan limits</button>
      <div role="status" data-limits>${summary}</div>
    </form>`;
}

function badge(client,base,e,utcTime,replies,limits) {
  const {kind,name,version,code,login,url,models}=client;
  return `<article class="panel client" id="client-${kind}">
    <div class="row"><h3>${e(name)}</h3>
      <strong class="provider-state${code==='ready'?' ready':''}">${stateText[code]??'Check client'}</strong></div>
    ${code==='ready'?`<p>${models.length} ${models.length===1?'model':'models'} · v${e(version)}</p>
      ${modelHistory(models,replies,base,e,utcTime)}
      ${allowance(client,base,e,utcTime,limits)}`
      :`${version?`<p>Installed · v${e(version)}${client.inWsl?' · WSL':''}</p>`:''}
        <p>${code==='off'?'Enable this client on the Studio host to check its sign-in.':e(messages[code]??'Check the client on this host.')}</p>
        <p><a href="${url}" rel="noreferrer">Set up on the host ↗</a> · ${client.inWsl?'In WSL · ':''}<code>${e(login)}</code></p>`}
    ${code!=='off'?`<form method="post" action="${base}/providers/refresh"><input type="hidden" name="provider" value="${kind}">
      <button class="quiet" aria-label="Refresh ${e(name)}">Refresh models</button></form>`:''}
  </article>`;
}

function matches(option,choice) {
  return option && option.id===choice.id && option.provider===choice.provider && option.model===choice.model &&
    (!option.digest || option.digest===choice.digest);
}

// The review is a snapshot, not permission to redirect existing work.
// Paginating a review repeats its preview. Never submit the save form.
export function savedModelTasks(base,work,available,selected,nameOf,e,utcTime,{review,stamp,rolePath}={}) {
  if (!work || (!work.total && !work.opened)) return '';
  const states={draft:'Draft',ready:'Not started',paused:'Paused',changed:'Scope changed',
    sending:'Dispatch pending',queued:'Queued',starting:'Starting',running:'Running',uncertain:'Check delivery'};
  const pageLink=(n,label)=>{
    if (!review) return `<a href="${rolePath??base+'/providers?'}modelPage=${n}#saved-model-work">${label}</a>`;
    return `<form method="post" action="${base}/providers/review?modelPage=${n}#saved-model-work">
      <input type="hidden" name="stamp" value="${e(stamp)}">
      <input type="hidden" name="group" value="${e(review.group.id)}">
      <input type="hidden" name="modelId" value="${e(review.option?.id??'')}">
      ${review.replace?'<input type="hidden" name="replace" value="yes">':''}
      <button class="quiet">${label}</button></form>`;
  };
  const summary=work.total===1?'1 existing Plan task keeps its model':work.total?
    work.total+' existing Plan tasks keep their models':'The list has changed';
  return `<details id="saved-model-work" class="saved-model-work"${work.opened?' open':''}><summary>${summary}</summary>
    ${work.total?`<p>Newest first. Open a task to review its mission. Pausing can’t recall a request already sent.</p>
    <ul>${work.tasks.map(({missionId,taskId,created,kind,ordinal,role,roleId,state,choice})=>{
      const href=base+'/missions/'+encodeURIComponent(missionId)+'#task-'+encodeURIComponent(taskId);
      const note=!available.some(item=>matches(item,choice))?' · unavailable':
        matches(selected.get(roleId),choice)?'':' · earlier choice';
      return `<li><a href="${href}"><small>${ordinal}. ${e(kind)}</small>
        ${e(role)} · ${states[state]}</a>
        <span>${e(nameOf(choice))}${note}</span><small>${utcTime(created)}</small></li>`;
    }).join('')}</ul>`:''}
    ${work.page>1||work.hasMore?`<div class="row">
      ${work.page>1?pageLink(work.total?work.page-1:1,work.total?'Newer tasks':'First page'):''}
      ${work.hasMore?pageLink(work.page+1,'Older tasks'):''}</div>`:''}
  </details>`;
}

export function providerContent(project,{clients,available,routing,requiresChoice,configuredLocalModel,review,saved,limits,work,replies=new Map()},nameOf,e,utcTime) {
  const base='/studio/projects/'+project.id;
  const {selected,stamp}=routing;
  const online=clients.some(c=>c.models.length);
  const onlineCount=[...selected.values()].filter(m=>isSubscription(m.provider)).length;
  const groups=[...teams,{id:'all',name:'All named roles',roles:allRoles}];
  const listed=choice=>available.some(x=>matches(x,choice));
  const current=groupsByModel(routing);
  const unavailable=current.filter(group=>!listed(group.source));
  const blocked=unavailable.reduce((count,group)=>count+group.roles.length,0);
  const recovery=blocked && !review ? `<section class="panel provider-recovery" aria-labelledby="routing-attention">
    <h2 id="routing-attention">${blocked} ${blocked===1?'role needs':'roles need'} a model check</h2>
    <p>These saved choices are unavailable. Restore the original client and account or choose a replacement for future work. Existing missions keep their original choices.</p>
    ${unavailable.map(({source,roles})=>`<details><summary>${e(nameOf(source))} · ${roles.length} ${roles.length===1?'role':'roles'}</summary>
      <ul>${roles.map(role=>`<li><a href="${base}/team/${role.id}#specialist-model">${e(role.name)}</a></li>`).join('')}</ul>
      ${isSubscription(source.provider)?`<a href="#client-${source.provider}">Check ${shortName[source.provider]}</a> · `:''}<a href="#assign">Switch by current model</a>
    </details>`).join('')}
  </section>` : '';
  const title=group=>{
    if (!group.source) return group.name;
    const [first,...others]=group.roles;
    const who=others.length?first.name+' + '+others.length:first.name;
    return (listed(group.source)?'':'Unavailable · ')+nameOf(group.source)+' · '+who;
  };
  const assignments=teams.map(group=>{
    const count=group.roles.filter(role=>selected.has(role.id)).length;
    return `<details><summary>${e(group.name)} <span class="muted">· ${count} of ${group.roles.length}</span></summary>
      <ul class="provider-list">${group.roles.map(({id,name})=>{
        const choice=selected.get(id);
        const missing=choice&&!listed(choice);
        return `<li><a href="${base}/team/${id}#specialist-model">${e(name)}</a>
          <span>${choice?e(nameOf(choice)):requiresChoice?'Unassigned':'Studio default'}${missing?' · unavailable':''}</span></li>`;
      }).join('')}</ul></details>`;
  }).join('');
  const menu = (label,items)=>items.length?`<optgroup label="${e(label)}">${items.map(c=>
    `<option value="${e(c.id)}">${e(nameOf(c))}</option>`).join('')}</optgroup>`:'';
  const defaults=requiresChoice?'Clear assignment':'Studio default';
  const retained=savedModelTasks(base,work,available,selected,nameOf,e,utcTime,{review,stamp});
  const action=review?`<section class="panel provider-form" id="confirm">
      <h2>Review assignments</h2>
      <p><strong>${review.group.source?'From ':''}${e(title(review.group))}</strong> · ${review.changes.length} ${review.changes.length===1?'role':'roles'} will change.</p>
      <p class="provider-destination">${review.group.source && (review.option || !requiresChoice)?'To ':''}${review.option?e(nameOf(review.option)):defaults}</p>
      <details open><summary>Included roles</summary><p>${review.changes.map(r=>e(r.name)).join(', ')}</p></details>
      <p>Only future assignments change.${retained?'':' Queued work keeps its original selection.'}</p>
      ${retained}
      <form method="post" action="${base}/providers/save">
      <input type="hidden" name="modelId" value="${e(review.option?.id??'')}">
      <input type="hidden" name="group" value="${e(review.group.id)}">
      <input type="hidden" name="stamp" value="${stamp}">
      <input type="hidden" name="receipt" value="${review.receipt}">
      ${review.replace?'<input type="hidden" name="replace" value="yes">':''}
      ${isSubscription(review.option?.provider)?`<p>${privacy}</p>
        <label class="provider-consent"><input type="checkbox" name="allow" value="yes" required>${consent}</label>`:''}
      <div class="row"><button class="action">Confirm assignments</button><a href="${base}/providers">Cancel</a></div></form></section>`
    :`<section class="panel provider-form" id="assign"><h2>Assign a model</h2>
      <p>Pick a team${current.length?', switch everyone using one model':''} or <a href="${base}/team">choose one specialist</a>.</p>
      ${available.length||selected.size?`<form method="post" action="${base}/providers/review#confirm">
      <input type="hidden" name="stamp" value="${stamp}">
      <label>${current.length?'Team or current model':'Team'}<select required name="group">
        <option value="">${current.length?'Choose who to change':'Choose a team'}</option>
        ${current.length?`<optgroup label="By current model">${current.map(group=>
          `<option value="${e(group.id)}">${e(title(group))}</option>`).join('')}</optgroup>`:''}
        <optgroup label="By team">${groups.map(group=>
          `<option value="${group.id}">${e(group.name)} · ${group.roles.length}</option>`).join('')}</optgroup></select></label>
      <label>Text model<select name="modelId"><option disabled selected value="_">Choose a model</option>
      ${selected.size?`<option value="">${defaults}</option>`:''}
      ${menu('Local',available.filter(c=>!isSubscription(c.provider)))}
      ${clients.map(c=>menu(c.name,c.models)).join('')}</select></label>
      ${selected.size?'<label class="provider-consent"><input type="checkbox" name="replace" value="yes">Replace existing choices for the selected roles</label>':''}
      <button class="action">Review assignments</button></form>`
        :'<p class="muted">Check a client below to see model choices.</p>'}
      <p class="muted">Changes apply to new work in this project.${retained?'':' Queued tasks keep their original model.'}</p>
      ${retained}
      </section>`;
  return `<div class="provider-desk">
    <header class="stage-heading"><a class="back" href="${base}/team">← ${e(project.title)} · Studio team</a>
      <h1>Providers &amp; models</h1>
      <p>${selected.size?`${onlineCount} on subscriptions · ${selected.size-onlineCount} on selected local models · `:''}${allRoles.length-selected.size} ${selected.size?'':'roles '}${requiresChoice?'unassigned':'on Studio default'}</p>
      ${configuredLocalModel&&!requiresChoice?`<p>${e(localDefaultName(configuredLocalModel))}</p>`:''}
    </header>
    <div class="provider-strip">${clients.map(({kind,code,models})=>`<a href="#client-${kind}"><strong>${shortName[kind]}</strong>
      <span class="provider-state${code==='ready'?' ready':''}">${code==='ready'?models.length+(models.length===1?' model':' models'):stateText[code]??'Check client'}</span>
      ${code==='ready'?`<span class="provider-proof">${models.some(m=>replies.has(m.digest))?'Has replied':'No reply yet'}</span>`:''}</a>`).join('')}</div>
    ${saved?'<p role="status" class="provider-saved">Assignments saved for new tasks. Existing missions are unchanged.</p>':''}
    ${recovery}
    <div class="provider-grid">${action}
      <section class="panel" id="assignments"><h2>Current assignments</h2>
        <p>Open a team to change one role.</p>${assignments}</section>
    <section class="provider-clients"><h2>Accounts on the Studio host</h2>
      <p>Sign in through the official clients. Refreshing models sends no question.</p>
      <p class="muted">View the last Plan reply recorded for each model in this project. Local calculations and older tasks without a provider record are excluded.</p>
      <div class="provider-cards">${clients.map(c=>badge(c,base,e,utcTime,replies,limits)).join('')}</div>
      ${clients.some(c=>c.code==='ready'&&supportsLimits(c.kind,c.version))?`<p class="muted">Check limits to read the current plan through the official client. Only this page shows the result. This sends no project text and reserves no usage.</p>
        <script type="module" src="/provider-limits.js"></script>`:''}
      ${clients.some(c=>c.kind==='antigravity'&&c.code==='ready')?'<p>Check which Google account is active before sending. Antigravity may report the same sign-in status after an account switch. Studio asks the CLI to keep extra AI credits off for its requests.</p>':''}
      ${clients.some(c=>c.code==='off')?`<details><summary>Enable clients on this computer</summary>
        <p>In the GameBrain folder, use <code>npm run start:subscriptions</code> on Linux or <code>npm.cmd run start:subscriptions</code> in Windows PowerShell. To limit which clients Studio checks, set <code>GAMEBRAIN_SUBSCRIPTIONS</code> to a list such as <code>codex,claude</code> on the host.</p>
        <p>If Claude Code is installed in Ubuntu on Windows, use <code>npm.cmd run start:subscriptions -- --claude-wsl=Ubuntu</code> and sign in to Claude Code inside Ubuntu.</p></details>`:''}
      <p>${online?privacy+' ':''}GameBrain never asks for your provider passwords or API keys. If a client goes offline, its assignments stop. Review any enabled extra usage in the official account settings.</p>
      <p class="muted">Each supported Plan task can send one text request. Second opinions, panel reviews, file inspections and the review council need local models. Builds and publishing keep their own workflows.</p>
    </section>
    </div>
  </div>`;
}
