import {findSpecialist} from '../specialist-roster.mjs';

export function stageInvite(base,{access,draft,subject,post},e,mode){
  return `<details data-fs-${mode}-invite${post?'':' open'}>
      <summary>${post?'Ask again':mode==='finish'?'Ask the art team':'Ask the acting team'}</summary>
      <p>${e(draft.disclosure)}</p>
      <a href="${base}/canvas?studioWork=${e(subject)}" target="_blank" rel="noopener">Choose models in Canvas ↗</a>
      ${access?`<form data-fs-${mode}-form method="post" action="${base}/canvas">
        <input type="hidden" name="scopeId" value="${access.scope}">
        <input type="hidden" name="askTeam" value="yes">
        <input type="hidden" name="id" value="${access.request}">
        <input type="hidden" name="studioWork" value="${e(subject)}">
        <fieldset><legend>Who should weigh in?</legend>${draft.crew.map(id=>`<label>
          <input data-fs-${mode}-seat type="checkbox" name="role-${id}" value="yes" checked>
          <span><b>${e(findSpecialist(id).name)}</b><small>${e(draft.parts.asks[id].split(' · ')[1])}</small></span>
        </label>`).join('')}</fieldset>
        <details><summary>Review questions</summary><p data-fs-${mode}-brief>${e(draft.question)}</p></details>
        <button data-fs-${mode}-send type="submit">${access.auto?'Start mission · YOLO':'Draft mission'}</button>
        <p data-fs-${mode}-sent role="status"></p>
      </form>`:'<p>Connect a text model and enable specialist conversations to invite people. You can still try the rehearsal options.</p>'}
    </details>`;
}
