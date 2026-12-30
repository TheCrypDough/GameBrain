// Local settings only. A saved voice choice never imports earlier dialogue.
const node=(tag,copy)=>{const el=document.createElement(tag);if(copy)el.textContent=copy;return el;};
function button(text){
  const el=node('button',text);el.type='button';return el;
}
function labeled(caption,input){
  const label=node('label',caption);
  label.append(input);
  return label;
}
const describe=v=>v.name+' · '+v.voice+' · '+v.pace;

export function matchVoice(container,base,roles){
  const box=node('div'),heading=button('Match a previous voice');
  heading.setAttribute('aria-expanded','false');
  const visible=()=>heading.getAttribute('aria-expanded')==='true';
  box.className='match-voice';
  const source=node('select'),target=node('select'),listen=node('audio'),search=node('input');
  const offer=button('Use voice and pace'),status=node('p'),info=node('p');
  const fields=node('div'),filter=labeled('Find a role or voice',search);
  fields.hidden=true;
  search.type='search';search.autocomplete='off';search.maxLength=80;
  listen.controls=true;listen.preload='none';listen.setAttribute('aria-label','Previous performance');
  status.setAttribute('role','status');
  fields.append(filter,labeled('Previous performance in this project',source),
    info,listen,labeled('Cast as',target),offer);
  box.append(heading,fields,status);
  container.before(box);
  let catalog=[],loading=false;
  const selected=()=>catalog.find(x=>x.job===source.value);
  function stop(){
    listen.pause();listen.removeAttribute('src');listen.load();
  }
  function show(){
    stop();
    const pick=selected(),role=roles()[target.selectedIndex];
    const ok=pick&&role&&[...role.voice.options].some(o=>o.value===pick.id);
    offer.disabled=!ok;
    source.disabled=!pick;
    listen.hidden=!pick;
    if(!pick){
      info.textContent='No match. Try another role, voice or format.';
      return;
    }
    listen.src=base+'/content/voice/'+pick.job+'/preview';
    info.textContent=pick.kind+' · '+pick.provider+' · '+(pick.ms/1000).toFixed(2)+' s. '+
      'Play the original line here. Only the voice and pace will change.';
    status.textContent=ok?'':'This voice is unavailable here. Choose an installed local voice.';
  }
  function list(){
    const q=search.value.toLowerCase().trim(),old=source.value;
    const groups=new Map();
    source.replaceChildren();status.textContent='';
    for(const take of catalog){
      if(q&&!(take.kind+' '+take.provider+' '+describe(take)).toLowerCase().includes(q))continue;
      if(!groups.has(take.kind)){
        const group=node('optgroup');
        group.label=take.kind;source.append(group);groups.set(take.kind,group);
      }
      groups.get(take.kind).append(new Option(describe(take),take.job));
    }
    if([...source.options].some(o=>o.value===old))source.value=old;
    show();
  }
  function destinations(){
    const value=target.value;
    target.replaceChildren(...roles().map((r,i)=>new Option(r.label,String(i))));
    if(value&&target.options[Number(value)])target.value=value;
  }
  async function open(){
    if(loading)return;
    loading=true;
    fields.hidden=true;
    status.textContent='Checking earlier performances…';
    try{
      const result=await fetch(base+'/content/voice?directions=1',
        {redirect:'error',headers:{accept:'application/json'}});
      if(!result.ok||!result.headers.get('content-type')?.includes('application/json'))throw Error();
      const {voices}=await result.json();
      if(!visible())return;
      if(!voices.length){
        status.textContent='Finish a local reading or audition in this project first.';
        return;
      }
      catalog=voices;search.value='';filter.hidden=voices.length<=5;
      destinations();list();
      fields.hidden=false;
    }catch{
      if(visible())status.textContent='Could not open previous voices. Check your Studio connection and reopen this list.';
    }finally{loading=false;}
  }
  function close(){
    heading.setAttribute('aria-expanded','false');
    fields.hidden=true;status.textContent='';stop();
  }
  heading.onclick=()=>{
    if(visible())return close();
    heading.setAttribute('aria-expanded','true');void open();
  };
  const root=container.closest('dialog, [data-na-desk], [data-ip-table]');
  root?.addEventListener('play',event=>{
    for(const media of root.querySelectorAll('audio'))if(media!==event.target)media.pause();
  },true);
  listen.onerror=()=>{if(listen.hasAttribute('src'))status.textContent='The preview is unavailable. You can still use its voice settings.';};
  search.oninput=list;
  source.onchange=target.onchange=show;
  offer.onclick=()=>{
    const pick=selected(),role=roles()[target.selectedIndex];
    if(!pick||!role||![...role.voice.options].some(o=>o.value===pick.id)){show();return;}
    role.voice.value=pick.id;role.pace.value=pick.pace;
    for(const field of [role.voice,role.pace])field.dispatchEvent(new Event('change',{bubbles:true}));
    listen.pause();
    status.textContent=role.label+' now uses '+pick.voice+' at '+pick.pace+' pace. Check the lines before recording.';
  };
  function silence(){if(document.hidden)listen.pause();}
  window.addEventListener('pagehide',()=>listen.pause());
  document.addEventListener('visibilitychange',silence);
  const dialog=container.closest('dialog');
  dialog?.addEventListener('close',close);
  for(let el=container;el;el=el.parentElement)if(el.tagName==='DETAILS')
    el.addEventListener('toggle',()=>{if(!el.open)close();});
  const observer=new ResizeObserver(()=>{if(!box.getClientRects().length)listen.pause();});
  observer.observe(box);
  return ()=>{
    if(visible()&&!fields.hidden){destinations();show();}
  };
}
