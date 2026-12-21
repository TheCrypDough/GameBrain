import {categories,readExchange,sendExchange,noteLimit} from './notes.mjs';

function download(name,body,type){
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([body],{type}));
  link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function exportPass(name,movie,notes){
  download(name+'.json',JSON.stringify(sendExchange(movie,notes)),'application/json');
}

export function exchange(root,info,actions){
  const q=k=>root.querySelector('[data-'+k+']'),panel=q('preview'),input=q('upload');
  const feedback=message=>{q('result').textContent=message;};
  const incoming=q('incoming'),current=info.pass?.notes??[];
  const movie=()=>({...info,clock:actions.clock()});
  if(info.pass){
    const name='review-pass-'+info.pass.version;
    q('export').onclick=()=>exportPass(name,movie(),current);
    q('plain').onclick=()=>{
      const {fps}=info.pass.clock;
      const lines=current.map(n=>(n.resolved?'Done':'Open')+' · Frame '+n.frame+' · '+
        (n.frame/fps).toFixed(3)+' s · '+categories[n.category]+'\n'+n.text);
      download(name+'.txt','Review pass '+info.pass.version+' · '+Number(fps.toFixed(3))+' fps · First frame 0\n\n'+
        lines.join('\n\n'),'text/plain;charset=utf-8');
    };
  }
  if(info.archived){q('pick').hidden=true;return;}
  let pending=[];
  const reset=()=>{
    pending=[];input.value='';panel.hidden=true;input.disabled=false;incoming.replaceChildren();feedback('');
    actions.preview(null);
  };
  input.onchange=async()=>{
    const file=input.files[0];
    if(!file)return;
    if(file.size>4*1024*1024){feedback('Use a file up to 4 MiB. Export without frame images.');input.value='';return;}
    if(!actions.clock()){feedback('Load a playable video first.');input.value='';return;}
    input.disabled=true;
    actions.reading(true);
    try{
      const raw=await file.text();
      let fileData;
      try{fileData=JSON.parse(raw);}catch{throw Error('Choose a valid JSON file.');}
      const result=readExchange(fileData,movie(),current);
      pending=result.pending;
      feedback([...result.warnings,pending.length+' new · '+result.duplicates+' already here · '+
        result.conflicts+' conflicting · '+result.skipped+' skipped (other cut, outside this video or invalid).'].join(' '));
      if(!pending.length){input.value='';input.disabled=false;return;}
      panel.hidden=false;
      for(const item of pending){
        const row=document.createElement('div'),pick=document.createElement('input'),label=document.createElement('label');
        pick.type='checkbox';
        label.append(pick,(item.resolved?'Done · ':'')+categories[item.category]+' · '+item.text);
        const button=document.createElement('button');
        button.type='button';button.className='quiet';button.textContent='See frame '+item.frame;
        button.onclick=()=>actions.preview(item);
        row.append(label,button);incoming.append(row);
      }
      actions.preview(pending[0]);
    }catch(e){
      input.disabled=false;input.value='';feedback(e.message);
    }finally{actions.reading(false);}
  };
  q('cancel').onclick=()=>{reset();input.focus();};
  q('accept').onclick=()=>{
    const boxes=incoming.querySelectorAll('input');
    const fresh=pending.filter((_,i)=>boxes[i].checked);
    if(!fresh.length)return feedback('Choose the notes to keep first.');
    if(fresh.length+current.length>noteLimit)return feedback('This review has room for '+(noteLimit-current.length)+' more notes.');
    actions.save([...current,...fresh],fresh[0].id);
  };
}
