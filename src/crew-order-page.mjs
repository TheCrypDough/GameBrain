import {gzipSync} from 'node:zlib';
import {studioLeadership,specialistTeams} from './specialist-roster.mjs';
import {roleSkill} from './role-skills.mjs';
import {workflows} from './workspace/workflows.mjs';
import {startingTeams} from './workspace/starting-teams.mjs';
import {labels,stepLimit} from './workspace/paths.mjs';
import {orderControls} from './workspace/order-page.mjs';

const orders=startingTeams(workflows.values()).map(({key,kind,title,steps,ask,check})=>[key,kind,title,steps,ask,check]);
// The same sorted IDs exist in the script-free roster. Encode one index
// per person to keep the offline download small.
const seats=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])].map(role=>role.id).sort();
const peers=seats.map(id=>seats.indexOf(roleSkill(id).peerId));
const data=gzipSync(JSON.stringify([orders,labels,stepLimit,peers]),{level:9,memLevel:5}).toString('base64');

export function offlineOrders(){
  return `<details id="team-production" hidden data-orders="${data}">
    <summary>Plan a production · ${orders.length} starting teams</summary>
    <p>Combine whole workflows and individual roles in up to ${stepLimit} steps. Open your file in Studio under <b>Team lineups → Move an order between devices</b>. Give the crew a brief there.</p>
    <label>Find a result or specialist<input type="search" data-po-find placeholder="NPC, anime, Steam…" maxlength="90"></label>
    <label>Starting team<select data-po-team></select></label>
    <p data-po-prompt></p>
    <button type="button" data-po-use>Use this order</button>
    <button type="button" data-po-join>Append and keep format</button>
    <label>Format<select data-po-kind></select></label>
    <div data-po-listing>
      <b data-po-total role="status"></b>
      <button data-po-jump type="button" hidden>Go to download ↓</button>
      <ol data-po-list></ol>
      <button type="button" data-po-undo disabled>Undo</button>
    </div>
    <label>Add a workflow or person<select data-po-extra></select></label>
    <button type="button" data-po-add>Add step</button>
    <div data-po-pair hidden>
      <label>Second opinion from<select data-po-reviewer></select></label>
      <button type="button" data-po-round>Draft, review, revise</button>
      <p>Replaces your order with three steps. The first person revises after the review. Studio adds editable starting directions.</p>
    </div>
    ${orderControls()}
  </details>`;
}
