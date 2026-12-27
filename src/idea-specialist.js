// No pitch text, storage or network access. Search and selection only
// change the native field. Each form works without this enhancement.
(() => {
  function setup(){
    const source=document.querySelector('[data-picker]');
    if(!source||source.dataset.ready)return;
    const select=source.querySelector('[name=guest]'),search=source.querySelector('[data-search-guest]');
    const craft=source.querySelector('[data-craft]'),notice=source.querySelector('[data-match-guest]');
    const note=document.querySelector('[data-guest-note]');
    const groups=[...select.querySelectorAll('optgroup')];
    const original=select.value;
    const normalize=s=>' '+s.normalize('NFKC').toLowerCase().replace(/[^\p{N}\p{L}]+/gu,' ').trim();
    function describe(){
      const item=select.selectedOptions[0];
      craft.textContent=item.dataset.focus||'';
      if(note){
        note.hidden=!select.value;
        note.querySelector('a').textContent=select.value?'First discussion · '+item.textContent:'';
      }else{
        const form=select.form;
        const pending=original!==select.value;
        form.querySelector('button').disabled=!pending;
        form.querySelector('[data-guest-error]').textContent='';
        source.closest('[data-opening-crew]').toggleAttribute('data-changed',pending);
      }
    }
    function filter(){
      const chosen=select.value;
      const words=normalize(search.value).trim().split(/\s+/u).filter(Boolean);
      let count=0,kept=false;
      const items=[];
      for(const group of groups){
        const copy=group.cloneNode(false);
        for(const option of group.children){
          const terms=normalize([group.label,option.textContent,option.dataset.terms,option.dataset.focus].join(' '));
          if(words.every(word=>terms.includes(' '+word)))count++;
          else if(option.value===chosen)kept=true;
          else continue;
          copy.append(option.cloneNode(true));
        }
        if(copy.children.length)items.push(copy);
      }
      select.replaceChildren(select.options[0],...items);
      select.value=chosen;
      notice.textContent=words.length?(count?count+(count===1?' match.':' matches.'):'No matches. Try a different word.')+
        (kept?' Current selection kept.':''):'';
      describe();
    }
    search.addEventListener('input',filter);
    search.addEventListener('keydown',event=>{
      if(event.key==='Enter'){event.preventDefault();select.focus()}
    });
    select.addEventListener('change',filter);
    if(note)note.querySelector('button').onclick=()=>{
      search.value='';
      select.value='';
      filter();
      document.getElementById('idea-brief').focus();
    };
    source.dataset.ready='true';
    search.closest('label').hidden=false;
    describe();
  }
  setup();
  document.addEventListener('gamebrain:guest',setup);
  addEventListener('pageshow',()=>document.querySelector('[data-picker] [name=guest]')?.dispatchEvent(new Event('change')));
})();
