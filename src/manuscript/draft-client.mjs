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
  const single=desk.hasAttribute('data-one');
  const changes=single?[]:differences(sources[0].full,sources[1].full);
  let position=-1,writing=false;
  const additions=[];
  function update(source){
    const {text,side,status,button}=source;
    const a=text.selectionStart,b=text.selectionEnd;
    const part=a===b?text.value:text.value.slice(a,b);
    const mode=a!==b?'selection':position>=0?'change':'draft';
    button.textContent=single?'Append '+(a===b?'original':'selection'):'Add '+mode+' '+side;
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
        (single?'Original':'Draft '+side)+(lines?' · Line '+from+(lines>1?'–'+(from+lines-1):''):'');
      update(source);
    }
    if(single)return;
    el('diff').textContent=!changes.length?'The words and spacing match.':
      (change?'Change '+(position+1)+' of '+changes.length:changes.length+' changed '+(changes.length===1?'passage':'passages'));
    el('change="back"').disabled=position<1;
    el('change="next"').disabled=position+1>=changes.length;
    el('change="all"').disabled=!change;
  }
  if(!single)el('change="back"').onclick=()=>show(position-1);
  if(!single)el('change="next"').onclick=()=>show(position+1);
  if(!single)el('change="all"').onclick=()=>show(-1);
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
    additions.push({start:original.length,end:next.length,removed:''});
    setDraft(next);
    note.textContent='Added '+part.length.toLocaleString()+' characters from '+by+'. You can edit the combined text below.';
    return true;
  }
  function replace(text,by,range,expected){
    const original=sources[0].full;
    if(!range||original.slice(range.start,range.end)!==expected)
      return 'Open the original invitation before changing this passage.';
    if(area.value!==original)
      return 'Your draft has changed. Undo additions or restore the original text before replacing. You can still add this passage at the end.';
    const {start,end}=range;
    const after=original.slice(0,start)+text+original.slice(end);
    if(after.length>area.maxLength)return 'This change is too long for the space left in the chapter.';
    additions.push({start,end:start+text.length,removed:expected});
    setDraft(after);
    area.focus({preventScroll:true});
    area.setSelectionRange(start,start+text.length);
    area.scrollIntoView({block:'center'});
    note.textContent='Trying the words from '+by+'. Undo this change to try another, or save your own draft.';
    return '';
  }
  show(-1);
  writingDesk(desk,sources,append,single?replace:null);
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
    const {start,end,removed}=additions.pop();
    setDraft(area.value.slice(0,start)+removed+area.value.slice(end));
    if(removed){
      area.focus({preventScroll:true});
      area.setSelectionRange(start,start+removed.length);
      note.textContent='Your original words are back.';
      return;
    }
    note.textContent='Removed the last addition.';
  };

}
