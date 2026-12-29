import {decisionFields,instruction,lockLimit} from './decisions.mjs';

export function decisionsPanel({entry,room},e){
  const {plan,id}=entry;
  const choices=decisionFields(plan);
  const protectedQuestion=['compare','review','edit'].includes(plan.need?.type);
  return `<section class="ws-fixed" id="creator-fields">
    ${plan.locks?`<h2>Fixed by you</h2>
      <ul data-ws-protected>${plan.locks.map(f=>`<li><span>${e(f.author)} · ${e(f.label)}</span>
        <strong dir="auto">${e(f.value)}</strong></li>`).join('')}</ul>`:''}
    ${plan.need?.type==='edit'?'<p class="ws-caption">Open the original editor to change the starting point or ask for a new proposal.</p>':protectedQuestion?'<p class="ws-caption">Edit a copy of the question to change these inputs. The specialist makes the recommendation.</p>':`<details>
      <summary>${plan.locks?'Change fixed fields':'Keep exact words in the crew’s draft'}</summary>
      <p>Add a name, line or rule that the specialist must use exactly. Studio fills that field for them. Leave the rest blank for the specialist.</p>
      <p class="ws-caption">The fixed words are shared with all recipients, even for separate replies. Other fields are proposals. Check them for contradictions. You can edit your own work later.</p>
      <form data-ws-protect="${id}" data-room="${room}" data-limit="${lockLimit}" method="post">
        ${choices.map(seat=>`<details>
          <summary>${e(seat.name)} <span data-ws-held></span></summary>
          ${seat.fields.map(([key,label,size,guide,choices])=>{
            const value=plan.locks?.find(f=>f.role===seat.id&&f.key===key)?.value;
            const prefix=instruction({label,author:seat.name,value:''});
            if(choices?.some(c=>/\D/u.test(c)))return `<label><strong>${e(label)}</strong><span>${e(guide)}</span>
              <select data-owner="${e(seat.id)}" data-lock="${e(key)}" data-initial="${e(value??'')}" data-prefix="${e(prefix)}">
                <option value="">Let the specialist choose</option>
                ${choices.map(choice=>`<option${value===choice?' selected':''}>${e(choice)}</option>`).join('')}
              </select>
            </label>`;
            return `<label><strong>${e(label)}</strong><span>${e(guide)}</span>
              <textarea rows="${size<100?1:2}" data-owner="${e(seat.id)}" data-lock="${e(key)}"
                data-prefix="${e(prefix)}"${choices?` data-choices="${e(choices.join(','))}" inputmode="numeric"`:''} maxlength="${size}" dir="auto">${e(value??'')}</textarea>
            </label>`;
          }).join('')}
        </details>`).join('')}
        <p class="ws-caption" data-ws-space role="status"></p>
        <div class="ws-line">
          <button class="ws-main" type="submit">Save a copy</button>
          <button type="button" data-ws-reset-locks>Reset fields</button>
        </div>
        <p role="alert"></p>
      </form>
    </details>`}
  </section>`;
}
