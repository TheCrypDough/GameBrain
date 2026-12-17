const form = document.querySelector('[data-story-editor]');
if (form) {
  const where = form.elements.where;
  const name = form.elements.name;
  const preview = form.querySelector('[data-story-preview]');
  const decision = form.elements.decision;
  function update() {
    const named = where.value === 'scene' || where.value === 'branch';
    name.closest('label').hidden = !named;
    name.disabled = !named;
    name.required = named;
    if (preview) {
      preview.textContent = decision.selectedOptions[0]?.dataset.direction ?? '';
      preview.hidden = !preview.textContent;
    }
  }
  form.addEventListener('change',update);
  window.addEventListener('pageshow',update);
  update();
}

const filter = document.querySelector('.book-filter');
if (filter) {
  const cards = [...document.querySelectorAll('#fact-list .fact-item')];
  const box = filter.querySelector('input');
  const medium = filter.querySelector('select');
  const count = document.querySelector('#fact-count');
  const empty = document.querySelector('#no-matches');
  const text = cards.map(card=>[...card.querySelectorAll('.fact-kicker,h3,.prose,.fact-place')]
    .map(el=>el.textContent).join(' ').normalize('NFC').toLowerCase());
  function filterList() {
    const terms = box.value.normalize('NFC').trim().toLowerCase().split(/\s+/u);
    let found = 0;
    cards.forEach((card,index)=>{
      const match = medium.value==='all' || card.dataset.medium==='both' || card.dataset.medium===medium.value;
      card.hidden = !(match && terms.every(term=>text[index].includes(term)));
      if (!card.hidden) found++;
    });
    empty.hidden=found>0;
    count.textContent=found===cards.length ? String(found) : found+' of '+cards.length;
  }
  function reset() {
    box.value='';
    medium.value='all';
    filterList();
  }
  filter.hidden=false;
  filter.addEventListener('input',filterList);
  filter.querySelector('button').addEventListener('click',()=>{
    reset();
    box.focus();
  });
  window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#fact-')) reset();});
  window.addEventListener('pageshow',filterList);
  filterList();
}

const check=document.querySelector('[data-check-scene]');
if (check) {
  const facts=[...check.querySelectorAll('[data-craft]')];
  const hint=check.querySelector('[data-crafts]');
  const writer=check.querySelector('[data-writer]');
  const range=document.querySelector('[data-scope-filter]');
  const message=document.querySelector('[data-range-changed]');
  const count=check.querySelector('#story-count');
  const button=check.querySelector('button');
  function crew() {
    const chosen=facts.filter(input=>input.checked);
    const filled=chosen.length>=4;
    for (const input of facts) input.disabled=filled && !input.checked;
    count.textContent=chosen.length+' of 4';
    hint.hidden=chosen.length>0;
    for(const previous of check.querySelectorAll('[data-member]')) previous.remove();
    for(const name of new Set(chosen.map(input=>input.dataset.craft))) {
      const member=document.createElement('li');
      member.dataset.member='';
      member.textContent=name;
      writer.before(member);
    }
    const changed=[...range.querySelectorAll('select')].some(select=>!select.selectedOptions[0].defaultSelected);
    message.hidden=!changed;
    if (button) button.disabled=changed || !chosen.length || chosen.length>4;
  }
  const scene=check.elements.scene, pick=check.elements.line;
  function choices() {
    const lines=scene.value.trim().split('\n');
    for (const [i,option] of [...pick.options].slice(1).entries()) {
      const value=lines[i]?.trim();
      option.hidden=!value;
      option.disabled=!value;
      option.textContent='Line '+(i+1)+(value?' · '+value.slice(0,55)+(value.length>55?'…':''):'');
    }
    if (pick.selectedOptions[0]?.disabled) pick.value='';
  }
  range.addEventListener('change',crew);
  scene.addEventListener('input',choices);
  check.addEventListener('change',crew);
  window.addEventListener('pageshow',choices);
  choices();
  window.addEventListener('pageshow',crew);
  crew();
}

const transfer=document.querySelector('[data-story-transfer]');
if (transfer) {
  const text=transfer.elements.line, status=transfer.querySelector('[role=status]');
  function room() {
    const free=text.maxLength-text.value.length;
    const split=/[\r\n\u2028\u2029]/u.test(text.value);
    status.textContent=split?'Keep the change on one line.':free<0?'Shorten by '+(-free)+' characters.':free+' characters left.';
    text.setCustomValidity(split||free<0?status.textContent:'');
  }
  text.addEventListener('input',room);
  window.addEventListener('pageshow',room);
  room();
}
