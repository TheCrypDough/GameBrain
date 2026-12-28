import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {trailerPasses,trailerShapes} from './trailer-cards.mjs';
import {seats,incoming} from './sequence.mjs';

// Suggest a useful first connection. All choices remain unsent until the
// creator prepares the saved order in Canvas and sends it.
function startingPoint(shape,fields){
  const first={character:'persona',lines:'choice',play:'loop',animation:'keys',prose:'turn'};
  return first[shape]??fields[0][0];
}

export function sequencePanel({id,plan},e){
  const {sequence}=plan;
  const order=seats(plan);
  const trailer=plan.key==='trailer'&&order.every(row=>trailerShapes[row.id]===row.shape);
  return `<section class="ws-route">
    ${sequence?`<h2>Who receives what</h2>
      <ol data-ws-receivers>${order.map((seat,i)=>`<li><strong>${e(seat.name)}</strong>
        <span>${e(incoming(sequence[i]))}</span></li>`).join('')}</ol>`:''}
    <details>
      <summary>${sequence?'Change connections':'Choose who receives what'}</summary>
      <p>Keep the lead and assignments. Each person can receive up to three specific fields from earlier proposals instead of the entire preceding reply.</p>
      <p class="ws-caption">Everyone still works from the shared brief. The lead sees the assignments. A selected field can repeat earlier details. Leave a person’s choices empty for an independent reading under this lead.</p>
      <form data-ws-sequence="${id}" data-budget="${specialistMessageLimit}" method="post">
        <p>01 · ${e(order[0].name)} starts from the lead’s direction.</p>
        ${order.slice(1).map((row,i)=>`<details data-ws-recipient="${e(row.id)}">
          <summary>0${i+2} · ${e(row.name)}<span data-ws-receives></span></summary>
          ${order.slice(0,i+1).map((source,j)=>`<fieldset>
            <legend>From ${e(source.name)}</legend>
            ${source.fields.map(([key,label,max])=>{
              const on=sequence?sequence[i+1].read.some(r=>r.from===source.id&&r.key===key):
                trailer?trailerPasses.some(([from,k,to])=>source.id===from&&key===k&&row.id===to):
                i===j&&key===startingPoint(source.shape,source.fields);
              return `<label class="ws-select"><input type="checkbox"
                value="${e(JSON.stringify([source.id,key,row.id]))}" data-via="${e(source.name+' · '+label)}" data-size="${max}"${on?' checked':''}>
                ${e(label)}</label>`;
            }).join('')}
          </fieldset>`).join('')}
        </details>`).join('')}
        <div class="ws-line"><button class="ws-main" type="submit">Save connected copy</button>
          <button type="button" data-ws-clear-sequence>Clear all</button></div>
        <p role="alert"></p>
        <p class="ws-caption">The original stays available. Saving sends nothing and starts no mission.</p>
      </form>
    </details>
  </section>`;
}
