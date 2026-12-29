import {gzipSync} from 'node:zlib';
import {workflows} from './workspace/workflows.mjs';
import {startingTeams} from './workspace/starting-teams.mjs';
import {labels,stepLimit} from './workspace/paths.mjs';
import {orderControls} from './workspace/order-page.mjs';

const orders=startingTeams(workflows.values()).map(({key,kind,title,steps,ask,check})=>[key,kind,title,steps,ask,check]);
const data=gzipSync(JSON.stringify([orders,labels,stepLimit]),{level:9}).toString('base64');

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
    ${orderControls()}
  </details>`;
}
