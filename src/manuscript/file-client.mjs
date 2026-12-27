// The source is local to this page. Neither the picker nor the preview
// is a named form field. Only an explicit addition edits the manuscript.
export function changeText(area,text){
  area.value=text;
  area.dispatchEvent(new Event('input',{bubbles:true}));
  area.setSelectionRange(text.length,text.length);
  area.scrollTop=area.scrollHeight;
}

const maxBytes=4*1024*1024;
async function readSource(file){
  if(!/\.(?:txt|md)$/iu.test(file.name))return {error:'Choose a .txt or .md file.'};
  if(file.size>maxBytes)return {error:'Open a file up to 4 MB, or paste a chapter.'};
  let bytes;
  try{bytes=await file.arrayBuffer()}
  catch{return {error:'Could not open the file. Try choosing it again.'}}
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/\r\n?/gu,'\n')}
  catch{return {error:'Save this file as UTF-8 text and try again.'}}
  if(!text.trim())return {error:'This file is empty. Choose a chapter with some text.'};
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text))return {error:'Choose plain text without binary or control characters.'};
  return {text};
}

export function openText(panel,area){
  const find=key=>panel.querySelector('[data-file-'+key+']');
  const picker=panel.querySelector('[data-file]'),preview=find('preview'),source=find('text');
  const add=find('add'),undo=find('undo'),status=find('status');
  let request=0,last;
  function candidate(){
    const from=source.selectionStart,to=source.selectionEnd;
    const all=from===to,count=all?source.value.length:to-from;
    add.textContent=all?'Add whole file':'Add selected text';
    const before=area.value;
    const gap=!before||before.endsWith('\n\n')?'':'\n\n';
    const room=area.maxLength-before.length-gap.length;
    if(count>room)return {message:'Select a shorter passage. Space for '+Math.max(0,room).toLocaleString()+' characters.'};
    const text=all?source.value:source.value.slice(from,to);
    if(!text.trim()||!text.isWellFormed())return {message:'Select a passage with complete words.'};
    const after=before+gap+text;
    if(last?.after===before&&last.text===text&&last.request===request)return {message:'Added at the end of your draft. Save the draft to keep it.'};
    if(before===text||before.endsWith('\n'+text))return {message:'This text is already at the end of the draft.'};
    const label=all?'In this file':'Selected';
    return {before,after,text,request,message:label+' · '+count.toLocaleString()+' characters. Check the draft before saving.'};
  }
  function update(){
    if(preview.hidden)return;
    const next=candidate();
    // A file can finish reading while the editor is waiting for a save.
    add.disabled=area.disabled||!next.after;
    status.textContent=next.message;
  }
  picker.onchange=async()=>{
    const current=++request,file=picker.files[0];
    preview.hidden=true;
    source.value='';
    add.hidden=true;
    add.disabled=true;
    status.textContent=file?'Opening in this browser…':'';
    if(!file)return;
    const value=await readSource(file);
    if(current!==request)return;
    if(value.error){status.textContent=value.error;return}
    source.value=value.text;
    preview.hidden=false;
    add.hidden=false;
    update();
  };
  for(const event of ['select','selectionchange','keyup','pointerup'])source.addEventListener(event,update);
  area.addEventListener('input',()=>{
    last=undefined;
    undo.hidden=true;
    update();
  });
  add.onclick=()=>{
    if(area.disabled)return;
    const next=candidate();
    if(preview.hidden||!next.after)return;
    changeText(area,next.after);
    last=next;
    undo.hidden=false;
    update();
    undo.focus({preventScroll:true});
  };
  undo.onclick=()=>{
    if(area.disabled||last?.after!==area.value)return;
    changeText(area,last.before);
    status.textContent='Undid the addition. Your previous draft is back.';
    (preview.hidden?picker:add).focus();
  };
  panel.hidden=false;
  return update;
}
