// A proposal can be opened at any point in its life. Only a current
// typed recommendation provides a link that applies a patch.
export function proposalCard(card,base,e){
  if(!card)return '';
  const url=base+'/workspace/'+card.source+'/'+card.editor+'?proposal='+card.id;
  return `<section class="ws-next" data-proposal-card>
    <strong>Editor proposal</strong>
    <p dir="auto">${e(card.start)}</p>
    ${card.correction?`<p>This answer was questioned. <a href="${base}/workspace/${card.correction}">Open correction →</a></p>`:
      card.receipt?`<p><strong>${e(card.pick)}</strong></p>
        <a class="ws-run" href="${url}&amp;answer=${card.receipt}" data-try-edit>Try this edit beside the original →</a>`:
      card.pick?`<p>${e(card.pick)} · The original is unchanged. Read the reason in Crew replies.</p>`:
      '<p>Review the assignment below and start a mission when ready. Return here for the proposed edit.</p>'}
    <p><a href="${url}">Open original controls</a></p>
    <details><summary>Edits the specialist can propose</summary>
      ${card.menu.map(text=>`<p>${e(text)}</p>`).join('')}
    </details>
  </section>`;
}

export function editorRequest(){
  return `<div class="rl-edit" data-edit>
    <button data-ed="open" type="button">Ask for an edit</button>
    <div data-ed="setup" class="rl-ask" hidden>
      <h3>One change to try</h3>
      <label>Specialist<select data-ed="role"></select></label>
      <label>Your goal<textarea rows="3" dir="auto" data-ed="goal"></textarea></label>
      <label>Required outcome<select data-ed="require"></select></label>
      <p class="rl-note">The specialist gets your goal, this summary and these choices.</p>
      <p data-ed="now"></p>
      <ol data-ed="menu"></ol>
      <small data-ed="holds"></small>
      <small>All controls are saved privately, including any words or moves. Photos stay on your device.</small>
      <button type="button" data-ed="save" class="rl-save">Prepare assignment →</button>
      <small>You review the assignment before starting the mission.</small>
      <button type="button" data-ed="cancel">Back to editing</button>
    </div>
    <p data-ed="status" role="status"></p>
  </div>`;
}
