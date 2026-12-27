import {specialistTeams} from './specialist-roster.mjs';
import {roleAliases} from './crew-vocabulary.mjs';
import {pitchGuest} from './idea-specialist.mjs';

export function guestPicker(e,guest){
  const selected=guest?.id??'';
  return `<div class="idea-guest" data-picker>
    <label hidden>Find a specialist
      <input type="search" autocomplete="off" maxlength="100" placeholder="For example, dialogue or water" data-search-guest>
    </label>
    <p class="muted" role="status" data-match-guest></p>
    <label>Specialist for the first discussion
      <select name="guest" autocomplete="off" form="${guest===undefined?'studio-pitch':'guest-form'}">
        <option value="">Six leads only</option>
        ${specialistTeams.map(({name,specialists})=>`<optgroup label="${e(name)}">
          ${specialists.map(role=>`<option value="${e(role.id)}" data-focus="${e(role.focus)}" data-terms="${e(roleAliases(role))}"${role.id===selected?' selected':''}>${e(role.name)}</option>`).join('')}
        </optgroup>`).join('')}
      </select>
    </label>
    <p data-craft role="status">${e(guest?.focus??'')}</p>
  </div>`;
}

export function guestForm(base,idea,e){
  const guest=pitchGuest(idea.guest_id);
  return `<details class="guest-choice">
    <summary>${guest?'Invited specialist · '+e(guest.name):'Add a specialist'}</summary>
    <form id="guest-form" data-guest-form action="${base}/idea#idea-discussion" method="post">
      <input name="intent" type="hidden" value="guest">
      <input name="requestId" type="hidden" value="${idea.intro_id}">
      <p>Invite one specialist alongside the six leads. The Main Studio Agent will read their advice. Later teams stay as they are.</p>
      ${guestPicker(e,guest)}
      <button class="quiet">Update invitation</button>
      <p class="muted">Check the team and models before sending. Updating the invitation sends no message.</p>
      <p data-guest-error role="alert"></p>
    </form>
  </details>`;
}
