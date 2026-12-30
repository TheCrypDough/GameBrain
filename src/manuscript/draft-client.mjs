import {writingDesk} from './writer-client.mjs';
import {changeText} from './file-client.mjs';
import {differences} from './draft-differences.mjs';

export function editDraftPair(desk,area){
  const el=tag=>desk.querySelector('[data-'+tag+']');
  const undo=el('revert'),note=el('insert');
  const sources=[...desk.querySelectorAll('[data-source]')].map(panel=>{
    const text=panel.querySelector('textarea');
    return {text,heading:panel.querySelector('.md-read'),full:text.value,side:panel.dataset.source,
      button:panel.querySelector('[data-add]'),status:panel.querySelector('[data-portion]')};
  });
  const changes=differences(sources[0].full,sources[1].full);
  let position=-1,writing=false;
  const additions=[];
  function update(source){
    const {text,side,status,button}=source;
    const a=text.selectionStart,b=text.selectionEnd;
    const part=a===b?text.value:text.value.slice(a,b);
    const mode=a!==b?'selection':position>=0?'change':'draft';
    button.textContent='Add '+mode+' '+side;
    status.textContent=part.length?part.length.toLocaleString()+' characters':'No text on this side';
    button.disabled=!part.trim()||!part.isWellFormed();
    return part;
  }
  function show(i){
    position=i;
    const change=changes[i];
    for(const source of sources){
      const {text,side,full}=source;
      const lines=change?.['lines'+side],from=change?.['from'+side];
      source.offset=change&&from>1?full.split('\n',from-1).join('\n').length+1:0;
      text.value=change?change[side.toLowerCase()]:full;
      text.classList.toggle('md-short',Boolean(change&&text.value.length<140&&lines<4));
      text.placeholder=lines===0?'Nothing here':!text.value.trim()?'Blank line':'';
      text.scrollTop=0;
      text.setSelectionRange(0,0);
      source.heading.textContent=
        'Draft '+side+(lines?' · Line '+from+(lines>1?'–'+(from+lines-1):''):'');
      update(source);
    }
    el('diff').textContent=!changes.length?'The words and spacing match.':
      (change?'Change '+(position+1)+' of '+changes.length:changes.length+' changed '+(changes.length===1?'passage':'passages'));
    el('change="back"').disabled=position<1;
    el('change="next"').disabled=position+1>=changes.length;
    el('change="all"').disabled=!change;
  }
  el('change="back"').onclick=()=>show(position-1);
  el('change="next"').onclick=()=>show(position+1);
  el('change="all"').onclick=()=>show(-1);
  function setDraft(value){
    writing=true;
    try{changeText(area,value);}finally{writing=false;}
    undo.disabled=!additions.length;
  }
  area.addEventListener('input',()=>{
    if(writing||!additions.length)return;
    additions.length=0;
    undo.disabled=true;
    note.textContent='Editing your own text. Use the text editor’s Undo for manual changes.';
  });
  function append(part,by){
    const original=area.value;
    const gap=!original||original.endsWith('\n\n')?'':original.endsWith('\n')?'\n':'\n\n';
    const next=original+gap+part;
    if(next.length>area.maxLength){
      note.textContent='Choose a shorter passage. This draft has room for '+Math.max(0,area.maxLength-original.length-gap.length).toLocaleString()+' more characters.';
      return false;
    }
    additions.push(original.length);
    setDraft(next);
    note.textContent='Added '+part.length.toLocaleString()+' characters from '+by+'. You can edit the combined text below.';
    return true;
  }
  writingDesk(desk,sources,append);
  for(const source of sources){
    const {text,button,side}=source;
    for(const event of ['select','keyup','pointerup','selectionchange'])text.addEventListener(event,()=>update(source));
    button.onclick=()=>{
      const part=update(source);
      if(!button.disabled)append(part,side);
    };
  }
  undo.onclick=()=>{
    if(!additions.length)return;
    setDraft(area.value.slice(0,additions.pop()));
    note.textContent='Removed the last addition.';
  };
  show(-1);
}
