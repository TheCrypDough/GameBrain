const pin=(base,link)=>base+'/'+link.from+'#review';

function later(view,link,e){
  const {base,project,take}=view;
  const path=link.arm==='left'?'A':'B',current=take.scene;
  const same=link.result===current[link.arm+'Value']&&link.payoff===current[link.arm+'Later']&&link.action===current[link.arm];
  return `<li class="sl-later" data-later="${link.arm}">
    <p><b>Path ${path}</b> · <a href="${pin(base,link)}">Take ${link.version}</a> · ${e(link.action)}</p>
    <p class="sl-quote">${e(link.payoff)}</p>
    ${!same?`<p>Compare with this take · ${e(current[link.arm])} → ${e(current[link.arm+'Value'])} → ${e(current[link.arm+'Later'])}</p>`:''}
    <p>${link.edition?`<a href="/studio/projects/${project.id}/revisions/${link.edition.id}/play">${e(link.edition.label)}</a> pairs this with`:'Latest draft written from this choice ·'}
      <a href="${base}/${link.to}">${e(link.title)} · Take ${link.nextVersion}</a></p>
    <p dir="auto">${e(link.opening)}</p>
    <details><summary>Check the next clue and Skip</summary>
      <p>From the earlier choice · ${e(link.result)}</p>
      <p>In the next scene · ${e(link.clue||'No clue yet')}</p>
      <p>After Skip · ${e(link.reminder||'No recovery line yet')}</p>
      <p>Does the player know enough to act? Check where the new motive could change what this scene reveals.</p>
    </details>
  </li>`;
}

function handoff(take,e){
  const {scene,checks}=take;
  return `<div class="sl-test-return">
    <h3>What does the player know at frame ${scene.handoff}?</h3>
    <p><b>Clue</b> · ${e(scene.clue||'No clue yet')}</p>
    <p><b>From the film</b> · ${e(scene.line)}</p>
    <p><b>After Skip</b> · ${e(scene.reminder||'No recovery line yet')}</p>
    ${checks.blocks.length?'':`<div class="sl-actions" data-rehearse-control hidden>
      <button type="button" data-handoff="watch" class="quiet">At the choice</button>
      <button type="button" data-handoff="skip" class="quiet">At the choice after Skip</button>
    </div><p class="sl-help">Both start at the decision and leave control with you. Try each action to see what happens later.</p>`}
  </div>`;
}

function characterChange({impact}){
  return impact.changed.some(k=>['want','secret','pov','actor','turn','bridge','voice','forbidden'].includes(k));
}

export function choiceLink({take,laterScenes}){
  return take&&(characterChange(take)||laterScenes?.length)?'<a href="#consequences">Trace consequences ↓</a>':'';
}

export function consequenceReview(view,e){
  const {take,laterScenes=[]}=view;
  const motives=characterChange(take);
  if(!motives&&!laterScenes.length)return '';
  return `<section id="consequences" data-consequences class="sl-block">
    <h2>Trace consequences</h2>
    ${motives?`<p>Read this change as the character. What would they notice now? What would they avoid saying?</p>
    <details><summary>Check voice and point of view</summary>
      <p><b>${e(take.scene.actor)}</b> · ${e(take.scene.want)}</p>
      <p>What they can know · ${e(take.scene.pov)}</p>
      <p>Voice under pressure · ${e(take.scene.voice)}</p>
      <p>Phrase to avoid · ${e(take.scene.forbidden||'None specified')}</p>
    </details>`:''}
    ${handoff(take,e)}
    ${laterScenes.length?`<details data-following>
      <summary>Later scenes · ${laterScenes.length} linked ${laterScenes.length===1?'choice':'choices'}</summary>
      <p>These links come from saved choices and playable editions. The originals stay attached to the take they used. Follow a scene to check what comes after it.</p>
      <ul>${laterScenes.map(link=>later(view,link,e)).join('')}</ul>
    </details>`:'<p class="sl-help">No later scene is linked to this or an earlier take. Review the two outcomes below.</p>'}
    <p><a href="#review">Go to author review</a></p>
  </section>`;
}
