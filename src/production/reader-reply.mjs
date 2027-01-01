const invalid=()=>{throw Error('Choose a complete JSON reply saved by the reader test.');};
export async function readReply(file,code){
  if(!file||!file.size||file.size>12000)invalid();
  let data;
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));}
  catch{invalid();}
  const line=(v,limit)=>typeof v==='string'&&v.length<=limit&&v.isWellFormed()&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(v);
  if(!data||Object.keys(data).length!==4||data.type!=='gamebrain-reader-v1'||
      !line(data.answer,480)||!data.answer.trim()||!line(data.why,240)||
      typeof data.code!=='string'||!/^[a-f0-9]{32}$/u.test(data.code))invalid();
  if(data.code!==code)throw Error('This reply matches a different invitation. Check the code on the saved draft.');
  return {answer:data.answer.trim(),why:data.why.trim()};
}

export function testDesk(root){
  if(!root)return ()=>{};
  const form=root.querySelector('[data-au-export] form');
  const code=form.elements.code.value;
  const box=root.querySelector('[data-au-return]');
  const input=box.querySelector('input'),note=box.querySelector('[role=status]');
  const view=box.querySelector('[data-au-reaction]');
  const expected=view.querySelector('[data-au-answer]'),why=view.querySelector('[data-au-reason]');
  let sequence=0;
  function clear(resetPicker=true){
    sequence++;
    view.hidden=true;
    note.textContent=expected.textContent=why.querySelector('p').textContent='';
    if(resetPicker)input.value='';
  }
  input.onchange=async()=>{
    const file=input.files[0];
    clear(false);
    if(!file)return;
    const ticket=sequence;
    try{
      const answer=await readReply(file,code);
      if(ticket!==sequence)return;
      expected.textContent=answer.answer;
      why.hidden=!answer.why;
      why.querySelector('p').textContent=answer.why;
      note.textContent='Read on this device. No upload or save.';
      view.hidden=false;
    }catch(e){if(ticket===sequence)note.textContent=e.message;}
  };
  view.querySelector('button[data-au-clear]').onclick=()=>{clear();input.focus();};
  window.addEventListener('pagehide',()=>{clear();form.elements.include.checked=false;});
  box.hidden=false;
  return paused=>{
    form.querySelector('button').disabled=paused;
    form.elements.include.disabled=paused;
    if(paused)form.elements.include.checked=false;
    form.querySelector('[data-au-test-paused]').hidden=!paused;
  };
}
