import {fields,clean,survey} from './form.mjs';
import {folderCheck} from './files.mjs';

const root=document.querySelector('[data-steam-review]');
const q=s=>root.querySelector(s);
const data=JSON.parse(q('[data-seed]').textContent);
const path=root.dataset.path;
const form=q('[data-review-form]'),session=q('[data-session]');
let dirty=false,busy=false;
const warn=e=>{if(dirty){e.preventDefault();e.returnValue=true;}};
function changed(){
  if(!dirty)addEventListener('beforeunload',warn);
  dirty=true;
  if(q('[data-step="record"]'))q('[data-step="record"]').disabled=true;
  q('[data-status]').textContent='Save to review your changes. Earlier notes stay on the previous record.';
}
async function submit(url,code,output,zone){
  if(busy)return;
  busy=true;
  zone.inert=true;
  output.textContent='Saving…';
  try{
    const result=await fetch(url,{method:'POST',body:new URLSearchParams(code),redirect:'error'});
    const info=await result.json();
    if(!result.ok){output.textContent=info.error;return;}
    dirty=false;
    if(location.pathname===path+'/'+info.id)location.reload();
    else location.assign(path+'/'+info.id);
  }catch{
    output.textContent='Check your Studio connection. Your entries are here. Retry to find a matching save.';
  }finally{busy=false;zone.inert=false;}
}

function editor(){
  let current;
  const tab=key=>{
    const record=key==='record';
    current=key;
    form.hidden=record;
    for(const el of root.querySelectorAll('[data-pane]'))el.hidden=el.dataset.pane!==key;
    for(const el of root.querySelectorAll('[data-step]'))el.setAttribute('aria-pressed',String(el.dataset.step===key));
    q('[data-next]').hidden=key==='target';
  };
  for(const step of root.querySelectorAll('[data-step]'))step.onclick=()=>tab(step.dataset.step);
  if(q('[data-fix]'))q('[data-fix]').onclick=()=>{
    tab(q('[data-fix]').dataset.fix);
    q('[data-step="'+current+'"]').focus();
  };
  q('[data-next]').onclick=()=>{
    tab(current==='idea'?'inventory':'target');
    q('[data-step="'+current+'"]').focus();
  };
  const list=q('[data-items]');
  const entries=()=>[...list.children].map(el=>Object.fromEntries([...el.querySelectorAll('[data-field]')].map(f=>[f.dataset.field,f.value])));
  const read=()=>clean({...Object.fromEntries(new FormData(form)),revision:form.elements.revision.value,items:entries()});
  function update(){
    let live=false;
    for(const [i,el] of [...list.children].entries()){
      const phase=el.querySelector('select').value;
      el.querySelector('legend').textContent='Group '+(i+1);
      el.querySelector('[data-part="description"]').hidden=!['prepared','live'].includes(phase);
      el.querySelector('[data-part="rights"]').hidden=el.querySelector('[data-part="feature"]').hidden=phase==='internal';
      live||=phase==='live';
    }
    q('[data-add]').disabled=list.children.length>=80;
    q('[data-runtime]').hidden=!live;
    q('[data-demo]').hidden=form.elements.kind.value!=='demo';
    if(live){
      const note=q('[data-cost]');
      try{
        const {cost}=survey(read());
        note.textContent=cost?cost.requests.toLocaleString('en-US')+' calls · up to $'+cost.cost+' per day at that rate.'+
          (cost.over?' Over the daily budget.':' Within the entered budget.'):'Enter all four values for a cost estimate.';
      }catch(error){note.textContent=error.message;}
    }
  }
  function add(item={}){
    const el=q('[data-item]').content.firstElementChild.cloneNode(true);
    el.querySelector('select').value=item.mode??'undecided';
    for(const key of Object.keys(fields))el.querySelector('[data-field="'+key+'"]').value=item[key]??'';
    el.querySelector('[data-remove]').onclick=()=>{
      if([...el.querySelectorAll('textarea')].some(t=>t.value)&&!confirm('Remove this group from your draft?'))return;
      el.remove();changed();update();q('[data-add]').focus();
    };
    list.append(el);
    return el;
  }
  for(const item of data.items)add(item);
  q('[data-add]').onclick=()=>{const el=add();changed();update();el.querySelector('select').focus();};
  const example=q('[data-example]');
  if(example)example.onclick=()=>{
    if(dirty){q('[data-status]').textContent='Keep your own entries. The example needs an empty review.';return;}
    const values={feeling:'Fictional example · A quiet sense of responsibility for the last passenger.',
      one:'Signal the driver with the station bell.',two:'Find a route through the blackout using the lamps.',
      three:'Decide which stop gets the last battery.',promise:'Guide the last tram home in a single night.'};
    for(const [key,value] of Object.entries(values))form.elements[key].value=value;
    add({name:'Localized station signs',mode:'prepared',feature:'Station map',description:'Example · AI helped translate the text on the station signs.'});
    add({name:'Passenger replies',mode:'live',feature:'On-board conversation',
      description:'Example · A language model creates short passenger responses during play.'});
    changed();update();example.hidden=true;
    q('[data-status]').textContent='Fictional practice entries. Review the two content groups next.';
  };
  form.oninput=()=>{changed();update();};
  form.onsubmit=async e=>{
    e.preventDefault();
    const note=q('[data-status]');
    try{await submit(path,{parent:data.id,record:JSON.stringify(read())},note,root);}
    catch(error){note.textContent=error.message;}
  };
  update();tab(data.id?'record':'idea');
}

if(form)editor();
if(q('[data-audit]'))folderCheck(q('[data-audit]'),data.files);
if(session){
  const prompts={
    clean:'On a clean machine, install this branch with an authorized account. Start in Steam without the editor. Record which controls, first action and exit you tried.',
    upgrade:'Use a disposable save made on the previous build. Update through Steam and check that your position, progression and controls survive. Record a blocker if no prior build exists.',
    promise:'Give someone the exact store promise. Record what they can reproduce in this build on the intended device.',
    boundaries:'Check the demo ends where promised. Inspect the export log and any packed assets for withheld content.',
    runtime:'Test the input rule, blocked response, player report, limit and offline fallback with fixtures first. Record any untested live conditions.'
  };
  session.elements.type.onchange=()=>{q('[data-recipe]').textContent=prompts[session.elements.type.value];};
  session.elements.type.onchange();
  function witness(pending){
    if(pending&&!dirty)addEventListener('beforeunload',warn);
    dirty=pending;
    for(const el of root.querySelectorAll('[data-step]:not([data-step="record"]),[data-fix]'))el.disabled=pending;
    session.querySelector('output').textContent=pending?'Record or clear this entry before editing the review.':'';
  }
  session.oninput=()=>witness(!!(session.elements.note.value||session.elements.outcome.value));
  session.onreset=()=>{witness(false);queueMicrotask(session.elements.type.onchange);};
  session.onsubmit=e=>{
    e.preventDefault();
    submit(path+'/'+data.id+'/observe',{record:JSON.stringify(Object.fromEntries(new FormData(session))),
      stamp:data.digest,prior:String(data.prior)},session.querySelector('output'),root);
  };
}
