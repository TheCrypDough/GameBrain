import {assetCodes,mentions} from './codes.mjs';
import {maxRows} from './plan.mjs';

function node(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}

export function shotMentions(form,config,rows,pins,{add,focus}){
  const panel=form.querySelector('[data-reg-mentions]');
  const summary=panel.querySelector('summary'),list=panel.querySelector('[data-reg-candidates]');
  const endpoint=form.getAttribute('action');
  const latest=new Map(config.register.map(asset=>[asset.code,asset]));
  const earlier=new Map(),waiting=new Set(),failed=new Set();
  let stamp;
  const sources=new Map(),sourceNames={script:'Script excerpt',notes:'Private scene notes'};
  const buttons=[...panel.querySelectorAll('[data-source-codes]')];
  for(const button of buttons)button.onclick=async()=>{
    const scope=button.dataset.sourceCodes;
    const message=panel.querySelector('[data-reg-scene] [role=status]');
    const url=endpoint+'?'+new URLSearchParams({...config.anchor,codes:scope});
    for(const control of buttons)control.disabled=true;
    message.textContent='Checking the saved choice…';
    try{
      const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw new Error();
      const {codes}=await response.json();
      sources.set(scope,codes);
      const n=mentions([[sourceNames[scope],codes]]).length;
      message.textContent=sourceNames[scope]+' · '+n+(n===1?' code':' codes')+'. Check the references below.';
    }catch{
      sources.clear();
      message.textContent='Could not check the codes. Check the production choice and connection before trying again.';
    }finally{
      refresh(true);
      for(const control of buttons)control.disabled=false;
    }
  };

  // A lookup sends only an existing project entry ID and a version number.
  // Recompute from the live draft on return, even if the mention was removed.
  async function lookup({ref,code,revision},id){
    if(waiting.has(ref))return;
    waiting.add(ref);
    const link=list.querySelector('[data-code-hit="'+ref+'"] button');
    link.disabled=true;
    link.textContent='Checking…';
    try{
      const result=await fetch(endpoint+'?'+new URLSearchParams({entry:id,revision}),
        {redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!result.ok)throw new Error();
      const item=await result.json();
      if(item.code!==code||item.revision!==revision)throw new Error();
      earlier.set(ref,item);
      failed.delete(ref);
    }catch{failed.add(ref);}
    finally{
      waiting.delete(ref);
      const restore=document.activeElement===link;
      stamp=undefined;
      refresh();
      if(restore)list.querySelector('[data-code-hit="'+ref+'"]')?.focus();
    }
  }
  function line(hit){
    const {ref,code,revision,from}=hit;
    const current=latest.get(code);
    const item=revision&&revision!==current?.revision?earlier.get(ref):current;
    const row=rows.find(r=>r.code===code&&(!revision||revision===r.revision));
    const box=document.createElement('div');
    box.dataset.codeHit=ref;
    box.tabIndex=-1;
    box.append(node('strong',ref),node('small',from.join(' · ')));
    const info=text=>box.append(node('p',text));
    function button(title,go,disabled=false){
      const el=node('button',title);
      el.disabled=disabled;
      el.type='button';
      el.onclick=go;
      box.append(el);
    }
    if(row){
      const version='v'+row.revision;
      info((pins.has(row.version)?'In this shot':'Missing pin')+' · '+version+
        (current&&row.revision!==current.revision?' · Current v'+current.revision:''));
      button('Review '+row.code,()=>focus(row));
      return box;
    }
    if(!current){info('No matching code. Check the variant in your register.');return box;}
    if(!item){
      if(revision>current.revision){
        info('This version is missing. The register lists v'+current.revision+'.');
      }else{
        info(failed.has(ref)?'Could not open this version. Check the register.':'Earlier version requested. Current v'+current.revision+'.');
        button(waiting.has(ref)?'Checking…':'Find '+ref,()=>lookup(hit,current.id),waiting.has(ref));
      }
      return box;
    }
    info(item.name+' / '+item.state+' · v'+item.revision);
    const used=rows.find(r=>r.version===item.file||r.code===item.code);
    if(!item.file)info('Planned · Add the file in the register.');
    else if(!pins.has(item.file))info('Missing pin · Pin this exact file in the Library first.');
    else if(used){
      info(used.code===code?'This shot uses v'+used.revision+'. Review it before replacing.':'That file already has a role in this shot.');
      button('Review existing reference',()=>focus(used));
    }else if(rows.length>=maxRows)info('The set is full.');
    else{
      info(item.cue);
      const via=Object.keys(sourceNames).find(scope=>from.includes(sourceNames[scope]));
      button('Add '+code+' v'+item.revision,()=>add(item,via));
    }
    return box;
  }
  function refresh(force=false){
    const value=key=>form.elements.namedItem(key).value;
    const hits=mentions([...config.boardCodes,['Title',assetCodes(value('title'))],
      ['Action',assetCodes(value('action'))],['Keep',assetCodes(value('keep'))],
      ...Array.from(sources,([scope,items])=>[sourceNames[scope],items])]);
    // Preserve focus on the current suggestion while editing an unrelated field.
    const signature=JSON.stringify([hits,rows.map(r=>[r.entry,r.version]),pins.size]);
    if(!force&&stamp===signature)return;
    stamp=signature;
    summary.textContent=hits.length?'Codes in this shot · '+hits.length:'Find codes in this shot';
    list.replaceChildren(...hits.map(line));
  }
  return refresh;
}
