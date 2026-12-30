// Selection stays on this page until the creator saves a new request.
// Send only the range. The Studio host reads the saved verdict itself.
export function playbackRequests(root,path,request){
  for(const form of root.querySelectorAll('form[data-moment-note]')){
    const field=form.querySelector('[data-words]');
    const quote=form.querySelector('[data-quote]');
    const status=form.querySelector('[role=status]');
    const clear=form.querySelector('[data-clear]');
    const submit=form.querySelector('[type=submit]');
    let start=0,end=0;
    const use=(from,to)=>{
      const text=field.value.slice(from,to).trim();
      if(to&&(!text||to-from>240)){
        use(0,0);
        status.textContent='Highlight up to 240 characters in your note.';
        return;
      }
      start=from;
      end=to;
      quote.textContent=text||'No excerpt selected.';
      clear.hidden=!end;
      status.textContent='';
    };
    form.querySelector('[data-use]').onclick=()=>use(field.selectionStart,field.selectionEnd);
    clear.onclick=()=>use(0,0);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      const {parent,requestId,comparison}=form.dataset;
      submit.disabled=true;
      form.inert=true;
      status.textContent='Saving a private follow-up…';
      try{
        const result=await request(path+'/save',{request:requestId,parent,
          plan:{key:'placement-review',comparison,start,end,question:form.elements.question.value}});
        if(typeof result?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(result.id))
          throw new Error('Check your saved discussions before trying again.');
        location.assign(path+'/'+result.id+'#crew-playback');
      }catch(error){
        form.inert=false;
        submit.disabled=false;
        status.textContent=error.message;
      }
    };
    window.addEventListener('pageshow',()=>{form.inert=false;submit.disabled=false;});
  }
}
