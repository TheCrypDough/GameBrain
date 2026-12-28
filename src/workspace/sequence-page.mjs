import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {suggestConnections} from './connections/suggest.mjs';
import {seats,incoming} from './sequence.mjs';

function sameInputs(seat,advice){
  return seat&&advice&&seat.read.length===advice.read.length&&
    advice.read.every(({from,key})=>seat.read.some(item=>item.from===from&&item.key===key));
}

export function sequencePanel({id,plan},e){
  const {sequence}=plan;
  const order=seats(plan);
  const advice=suggestConnections(plan,order);
  const byRole=new Map(advice.map(row=>[row.id,row]));
  return `<section class="ws-route ws-connections" id="connections">
    ${sequence?`<h2>Who receives what</h2>
      <ol data-ws-receivers>${order.map((seat,i)=>`<li><strong>${e(seat.name)}</strong>
        <span>${e(incoming(sequence[i]))}</span>
        ${sameInputs(sequence[i],byRole.get(seat.id))?`<small>${e(byRole.get(seat.id).why)}</small>`:''}</li>`).join('')}</ol>`:''}
    <details>
      <summary>${sequence?'Change connections':'Choose who receives what'}
        ${!sequence&&advice.length?`<span>Suggested handoffs for ${advice.length} of ${order.length-1} recipients · review before saving</span>`:''}</summary>
      <p>Keep the lead and assignments. Each person can receive up to three specific fields from earlier proposals instead of the entire preceding reply.</p>
      <p class="ws-caption">Everyone still works from the shared brief. The lead sees the assignments. A selected field can repeat earlier details. Leave a person’s choices empty for an independent reading under this lead.</p>
      <form data-ws-sequence="${id}" data-budget="${specialistMessageLimit}" method="post">
        <p>01 · ${e(order[0].name)} starts from the lead’s direction.</p>
        ${order.slice(1).map((row,i)=>{
          const tip=byRole.get(row.id);
          return `<details data-ws-recipient="${e(row.id)}">
          <summary>0${i+2} · ${e(row.name)}<span data-ws-receives></span>
            ${tip?`<small data-ws-reason hidden>${e(tip.why)}</small>`:''}</summary>
          ${order.slice(0,i+1).map(source=>`<fieldset>
            <legend>From ${e(source.name)}</legend>
            ${source.fields.map(([key,label,max])=>{
              const matches=r=>r.from===source.id&&r.key===key;
              const advised=tip?.read.some(matches);
              const on=sequence?sequence[i+1].read.some(matches):advised;
              return `<label class="ws-select"><input type="checkbox"
                value="${e(JSON.stringify([source.id,key,row.id]))}" data-via="${e(source.name+' · '+label)}" data-size="${max}"${advised?' data-suggested':''}${on?' checked':''}>
                ${e(label)}</label>`;
            }).join('')}
          </fieldset>`).join('')}
        </details>`;}).join('')}
        <div class="ws-line"><button class="ws-main" type="submit">Save connected copy</button>
          ${advice.length?'<button type="button" data-ws-use-suggested>Use suggested handoffs</button>':''}
          <button type="button" data-ws-clear-sequence>Clear all</button>
          <button type="button" data-ws-reset-sequence hidden>Undo changes</button></div>
        <p role="alert"></p>
        <p class="ws-caption">The original stays available. Saving sends nothing and starts no mission.</p>
      </form>
    </details>
  </section>`;
}
