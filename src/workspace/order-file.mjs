// This is a portable order of stock jobs. Project text, names for drafts,
// account choices, approvals and message content are never file fields.
// Repeating a step gives it a separate position in the receiving Studio.
export const orderFileLimit=16384;

function validate(value){
  if(!value)throw new Error('Choose a production order from the current Studio catalog.');
}

function rows(steps,entries,limit){
  validate(Array.isArray(steps)&&steps.length>0&&steps.length<=limit);
  return steps.map(key=>{
    validate(typeof key==='string'&&entries.has(key));
    return [key,...entries.get(key).roles];
  });
}

export function orderFile({kind,steps},{entries,labels,limit}){
  validate(typeof kind==='string'&&Object.hasOwn(labels,kind));
  const data={type:'GameBrain production order',version:1,kind,steps:rows(steps,entries,limit)};
  const file=JSON.stringify(data,null,2)+'\n';
  validate(new TextEncoder().encode(file).length<=orderFileLimit);
  return file;
}

export function readOrder(bytes,{entries,labels,limit}){
  validate(bytes.byteLength<=orderFileLimit);
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  validate(data?.type==='GameBrain production order'&&data.version===1&&Object.keys(data).length===4&&
    typeof data.kind==='string'&&Object.hasOwn(labels,data.kind)&&Array.isArray(data.steps));
  const steps=data.steps.map(item=>Array.isArray(item)?item[0]:null);
  validate(JSON.stringify(rows(steps,entries,limit))===JSON.stringify(data.steps));
  return {kind:data.kind,steps};
}

export function portableOrder(panel,catalog,current,apply){
  const el=key=>panel.querySelector('[data-order-'+key+']');
  const {entries,limit,labels}=catalog;
  const open=el('open'),save=el('save'),message=el('message'),preview=el('preview');
  const use=el('use'),append=el('append');
  let candidate,revision=0;
  function clear(){
    revision++;
    candidate=null;
    use.hidden=append.hidden=true;
    preview.replaceChildren();
    message.textContent='';
  }
  function refresh(){
    const state=current();
    save.disabled=!state?.steps.length;
    use.disabled=!state;
    append.hidden=!candidate||!state?.steps.length;
    append.disabled=!candidate||!state||state.steps.length+candidate.steps.length>limit;
    append.textContent=append.disabled?'Combined order exceeds '+limit+' steps':'Add at the end and keep format';
  }
  open.onchange=async()=>{
    clear();
    const turn=revision,file=open.files[0];
    open.value='';
    if(!file)return;
    try{
      validate(file.size<=orderFileLimit);
      const next=readOrder(await file.arrayBuffer(),catalog);
      if(turn!==revision)return;
      candidate=next;
      const people=new Set(next.steps.flatMap(key=>entries.get(key).roles));
      message.textContent=[labels[next.kind],next.steps.length+(next.steps.length===1?' step':' steps'),
        people.size+(people.size===1?' person':' people')].join(' · ')+'. Review before applying.';
      for(const key of next.steps){
        const item=document.createElement('li');
        item.textContent=entries.get(key).name;
        preview.append(item);
      }
      use.hidden=false;
      refresh();
    }catch{
      if(turn===revision)message.textContent='Choose a GameBrain production order that matches these people and workflows. Your order is unchanged.';
    }
  };
  function commit(join){
    const state=current();
    if(!candidate||!state)return;
    const next=join?{kind:state.kind,steps:[...state.steps,...candidate.steps]}:candidate;
    if(next.steps.length>limit)return;
    clear();
    apply(next,join);
    message.textContent='Order updated. You can undo this change.';
  }
  use.onclick=()=>commit(false);
  append.onclick=()=>commit(true);
  save.onclick=()=>{
    const state=current();
    if(!state?.steps.length)return;
    const text=orderFile(state,catalog);
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    a.download='GameBrain-production-order.json';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
  return refresh;
}
