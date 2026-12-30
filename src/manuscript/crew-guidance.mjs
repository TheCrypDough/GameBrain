// Each invitation opts in separately. Inspecting guidance is an authenticated
// local read and never starts a mission, including in automatic mode.
export function crewGuidance(panel,project,refresh){
  const ui=key=>panel.querySelector('[data-sc-'+key+']');
  const area=ui('guides'),summary=ui('summary'),sent=ui('sent');
  const boxes=[...panel.querySelectorAll('[data-sc-ref]')];
  const quote=box=>ui('quote="'+box.value+'"');
  const selected=()=>boxes.filter(b=>b.checked).map(box=>({pick:box.value,quote:!!quote(box)?.checked}));
  let request=0,last=null;
  function render(target,words){
    target.replaceChildren();
    for(const item of words){
      const caption=document.createElement('strong'),text=document.createElement('p');
      caption.textContent=item.topic+' · '+item.name;
      text.textContent=item.guide;
      text.dir='auto';
      target.append(caption,text);
      if(item.passage){
        const p=document.createElement('blockquote');
        p.textContent=item.passage;p.dir='auto';
        target.append(p);
      }
    }
  }
  function update(){
    last=null;request++;
    const count=selected().length;
    for(const box of boxes){
      box.disabled=count>=4&&!box.checked;
      const extra=quote(box);
      if(extra){
        extra.disabled=!box.checked;
        if(!box.checked)extra.checked=false;
      }
    }
    ui('count').textContent=count?count+' selected · Preview required':'None selected';
    ui('status').textContent=count?'Preview these references before asking the crew.':'No references selected.';
    ui('preview').disabled=!count;
    summary.hidden=!count;
    ui('words').replaceChildren();
    refresh();
  }
  if(area){
    area.onchange=update;
    ui('preview').onclick=async()=>{
      const id=++request;
      last=null;refresh();
      const data={medium:area.dataset.medium,references:selected()};
      ui('preview').disabled=true;
      ui('status').textContent='Checking the current guidance…';
      try{
        const response=await fetch(project+'/manuscript/continuity',{method:'POST',redirect:'error',
          signal:AbortSignal.timeout(15000),headers:{accept:'application/json'},
          body:new URLSearchParams({action:'preview',data:JSON.stringify(data)})});
        const result=await response.json();
        if(id!==request)return;
        if(!response.ok||!result.receipt)throw Error(result.error||'Check the selected references.');
        last={references:data.references,receipt:result.receipt};
        ui('status').textContent='These are the extra words all six specialists will receive.';
        ui('count').textContent=last.references.length+' selected · Preview ready';
        render(ui('words'),result.words);
        summary.hidden=true;
      }catch(error){
        if(id!==request)return;
        last=null;
        ui('count').textContent='Check the references';
        ui('words').replaceChildren();summary.hidden=false;
        ui('status').textContent=error.message||'Check the Studio connection.';
      }finally{
        if(id===request){ui('preview').disabled=false;refresh();}
      }
    };
  }
  return {
    ready:()=>last?JSON.stringify(last.references)===JSON.stringify(selected()):!selected().length,
    fields:()=>last?{guidance:JSON.stringify(last)}:{},
    reset(){
      if(!area)return;
      for(const box of boxes)box.checked=false;
      update();area.open=false;
    },
    report(data){
      const words=data.guides??[];
      sent.hidden=!words.length;
      if(!words.length){sent.replaceChildren();return;}
      render(sent,words);
      const h=document.createElement('h3');
      h.textContent=data.referenceChanged?'Earlier guidance · check again':'Guidance for this crew';
      sent.prepend(h);
    }
  };
}
