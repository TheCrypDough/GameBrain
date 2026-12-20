// Local filtering only. Preserve the complete native select when JS is off.
(() => {
  const panel=document.querySelector('.cc-vote');
  if(!panel)return;
  const search=panel.querySelector('[type=search]');
  const select=panel.querySelector('select[name=role]');
  const original=Array.from(select.querySelectorAll('optgroup'));
  const status=panel.querySelector('[role=status]');
  const chosen=panel.querySelector('.cc-chosen');
  const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,' ').trim();
  function selected() {
    chosen.textContent=select.value?select.selectedOptions[0].textContent:'';
  }
  function filter(){
    const last=select.value;
    const terms=normalize(search.value).split(/\s+/u).filter(Boolean);
    for(const g of select.querySelectorAll('optgroup'))g.remove();
    let count=0;
    for (const g of original) {
      const group=g.cloneNode(false);
      for(const opt of g.children){
        const s=normalize(g.label+' '+opt.textContent);
        if(!terms.every(word=>s.includes(word)))continue;
        group.append(opt.cloneNode(true));
        count++;
      }
      if(group.children.length)select.append(group);
    }
    select.value=[...select.options].some(o=>o.value===last)?last:'';
    selected();
    status.textContent=count?count+(count===1?' match.':' matches.'):'No match. Clear the filter or defer to a person.';
  }
  search.closest('label').hidden=false;
  search.addEventListener('input',filter);
  search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();select.focus()}});
  select.addEventListener('change',selected);
  filter();
})();
