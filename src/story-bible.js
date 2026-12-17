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
