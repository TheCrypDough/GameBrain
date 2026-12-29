// Reconcile controls only when the actual choices change. Frame updates
// and a changing distance must never steal focus or narrate every metre.
export function meeting(root,act){
  const find=name=>root.querySelector('[data-partner-'+name+']');
  const panel=find('panel'),body=find('text'),options=find('options'),state=find('state');
  let lastOptions,lastLine;
  function reset(){
    lastOptions=lastLine=null;
    panel.hidden=true;
  }
  function draw({name,beat,line,hint,notice,kept,metres,options:rows}){
    panel.hidden=false;
    const status=beat+(kept?' · Remembered':'')+' · '+metres+' m';
    if(state.textContent!==status)state.textContent=status;
    const next=[name,line,notice,hint].join('\n');
    if(next!==lastLine){
      lastLine=next;
      find('name').textContent=name;
      body.textContent=[line,notice,hint].filter(Boolean).join(' ');
      body.hidden=!body.textContent;
    }
    const key=JSON.stringify(rows);
    if(lastOptions===key)return;
    lastOptions=key;
    const prior=options.contains(document.activeElement)?document.activeElement.dataset.reply:null;
    find('who').hidden=!rows.some(row=>row.id==='choose');
    options.replaceChildren(...rows.map(({id,label})=>{
      const b=document.createElement('button');
      b.type='button';
      b.dataset.reply=id;
      b.dir='auto';
      b.textContent=label;
      b.onclick=()=>act(id);
      return b;
    }));
    if(prior)(Array.from(options.children).find(b=>b.dataset.reply===prior)??options.firstChild)?.focus({preventScroll:true});
  }
  return {reset,draw};
}
