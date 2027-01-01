// Load accepted decisions on request. The shot package uses only the lines
// the creator can see in Action, Keep and Exclude.
export function directions(form,initial,refresh){
  const box=form.querySelector('[data-sr-rules]');
  const find=key=>box.querySelector('[data-rule-'+key+']');
  const linked=box.querySelector('[data-rules-in-use]');
  const term=find('term'),pick=find('pick'),hint=find('hint'),choices=find('choices');
  const status=find('status'),add=find('add'),target=find('field'),preview=find('preview');
  const names={keep:'Keep',avoid:'Exclude',action:'Action'};
  const field=name=>form.elements.namedItem(name);
  const includes=(text,line)=>('\n'+text.trim()+'\n').includes('\n'+line+'\n');
  let links=initial.slice(),results=[],started=false,search;
  const active=r=>includes(field(r.field).value,r.direction);
  function render(){
    linked.replaceChildren(...links.map(rule=>{
      const panel=document.createElement('div'),name=document.createElement('strong'),line=document.createElement('span');
      name.textContent=names[rule.field]+' · '+rule.title;
      line.dir='auto';
      line.textContent=rule.direction;
      const remove=document.createElement('button');
      remove.className='quiet';
      remove.type='button';
      remove.textContent='Unlink and keep wording';
      remove.onclick=()=>{
        links=links.filter(r=>r!==rule);
        render();
        refresh();
        term.focus();
        status.textContent='Unlinked. You can still edit or remove the words in '+names[rule.field]+'.';
      };
      panel.append(name,line);
      if(!rule.current){
        const warning=document.createElement('strong');
        warning.className='sr-hold';
        warning.textContent='Superseded. Update the wording or unlink before saving another version.';
        panel.append(warning);
      }
      panel.append(remove);
      return panel;
    }));
  }
  for(const key of Object.keys(names))field(key).addEventListener('input',()=>{
    const kept=links.filter(active);
    if(kept.length===links.length)return;
    links=kept;
    render();
    status.textContent='The edited line is now your own wording. Its previous rule was unlinked.';
  });
  function show(){
    const selected=results.find(r=>r.id===pick.value);
    preview.textContent=selected?.direction||'';
    hint.textContent='';
    add.disabled=!selected;
  }
  async function load(){
    started=true;
    search?.abort();
    const token=search=new AbortController();
    const query=term.value.trim();
    status.textContent='Finding accepted decisions…';
    choices.hidden=true;
    try{
      const signal=AbortSignal.any([token.signal,AbortSignal.timeout(12000)]);
      const r=await fetch(form.getAttribute('action')+'?rules='+encodeURIComponent(query),{redirect:'error',signal});
      if(!r.ok)throw new Error();
      const {rules,more}=await r.json();
      if(search!==token)return;
      results=rules;
      pick.replaceChildren(...rules.map(d=>new Option(d.title,d.id)));
      choices.hidden=!rules.length;
      status.textContent=more?'Showing the latest 40 matches. Narrow the search to find older decisions.':
        rules.length?'Choose a direction and check the exact wording.':
        query?'No matches. Try a shorter search.':'No accepted decisions yet. Start from a take note or Project decisions.';
      show();
    }catch{
      if(search===token)status.textContent='Could not load rules. Try again. Your words are still here.';
    }
  }
  pick.onchange=show;
  target.onchange=show;
  term.oninput=()=>{
    search?.abort();
    search=null;
    choices.hidden=true;
    status.textContent='Select Find rules or press Enter.';
  };
  term.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing){event.preventDefault();load()}
  };
  find('search').onclick=load;
  box.addEventListener('toggle',()=>{if(!started&&box.open)load()});
  add.onclick=()=>{
    const rule=results.find(r=>r.id===pick.value);
    if(!rule||choices.hidden)return;
    const input=field(target.value),wording=rule.direction;
    const present=includes(input.value,wording);
    const next=present?input.value:input.value+(input.value&&!input.value.endsWith('\n')?'\n':'')+wording;
    const error=links.some(row=>row.id===rule.id)?'This rule is already linked.':
      links.length>=12?'Use up to 12 rules in a shot.':
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]|@\s*(?:image|video|audio)\s*\d/iu.test(wording)?
        'Use plain directions. The shot editor supplies reference numbers.':
      next.length>input.maxLength?'This would exceed '+input.maxLength+' characters. Shorten the shot text first.':'';
    if(error){hint.textContent=error;return}
    input.value=next;
    links.push({...rule,field:target.value});
    input.closest('details').open=true;
    render();
    refresh();
    hint.textContent=(present?'Linked existing wording in ':'Added to ')+names[input.name]+'. You can edit the words to unlink.';
    input.focus();
    input.setSelectionRange(next.length,next.length);
  };
  render();
  return ()=>links.filter(active).map(({id,field})=>({id,field}));
}
