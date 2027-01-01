import {specialistModelName,localDefaultName} from '../subscriptions/page.mjs';

export function retryCrewPanel(base,id,view,e){
  if(!view)return '';
  const {log,choices,reason,saved,key,defaultModel}=view;
  const online=choices?.filter(t=>t.online).length;
  return `<section class="panel catch-up" id="crew-retry" aria-labelledby="crew-retry-title">
    <div><h2 id="crew-retry-title">${key?'Finish the team’s work':'Crew attempts'}</h2>
      ${key?`<p>${saved?`${saved} completed ${saved===1?'reply stays':'replies stay'} in place. `:''}Only the people listed here will try again. They keep their approved instructions and receive just the fields assigned to them.</p>
      <ul>${choices.map(t=>`<li><div><strong>${e(t.name)}</strong><span>Try ${t.number}</span></div>
        <span>${e(t.model?specialistModelName(t.model):localDefaultName(defaultModel))}</span></li>`).join('')}</ul>`:''}
      ${reason?`<p>${e(reason)}</p>`:''}
      ${log.length?`<details><summary>Previous attempts</summary>
        <ul>${log.map(t=>`<li>${e(t.specialist)} · Try ${t.attempt-1} · ${t.state==='interrupted'?'Interrupted':'Failed'} · ${t.delivered?'Request received':'No delivery receipt'}</li>`).join('')}</ul>
        ${log.length===40?'<p>Showing the most recent 40 attempts.</p>':''}</details>`:''}
    </div>
    ${key?`<form class="catch-assign" method="post" action="${base}/missions/${e(id)}/retry-crew">
      <h3>Continue this conversation</h3>
      <p>Retry starts the remaining work now. It keeps the model choices shown here. Other teams waiting on these answers may continue under their existing approvals.</p>
      ${online?`<p>Up to ${online} new subscription request${online===1?'':'s'}. Each service may receive its approved brief, assignment and linked fields. A previous attempt may have counted toward your allowance.</p>`:''}
      <input type="hidden" name="key" value="${e(key)}">
      <button class="action" type="submit">Approve and retry ${choices.length} ${choices.length===1?'assignment':'assignments'}</button>
    </form>`:''}
  </section>`;
}
