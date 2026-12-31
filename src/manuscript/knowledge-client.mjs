import {requestId} from '../studio-request.mjs';
import {audienceName,describeState,gameMedium,knowledgeAt,knowledgeLimit,knowledgeSlots,orderOf} from './knowledge.mjs';

function text(tag,value){
  const node=document.createElement(tag);
  node.textContent=value;
  return node;
}
const at=(step,i)=>i+1+' · '+(step.title.trim()||'Untitled beat');

// Three parallel lines use one scale, from the opening through the end.
// The current instant is always visible, including at either endpoint.
function rail(when,order,now){
  const svg=(tag,attrs)=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
    return el;
  };
  const chart=svg('svg',{viewBox:'0 0 1000 16',preserveAspectRatio:'none','aria-hidden':'true'});
  const x=i=>5+990*i/order.size;
  chart.append(svg('rect',{x:5,y:5,width:990,height:6,rx:3,class:'kn-line'}));
  if(when==='opening'||order.has(when)){
    const at=when==='opening'?5:x(order.get(when)+1);
    chart.append(svg('rect',{x:at,y:5,width:995-at,height:6,rx:3,class:'kn-lit'}),
      svg('rect',{x:at-4,y:2,width:8,height:12,rx:2,class:'kn-lit'}));
  }
  chart.append(svg('rect',{x:x(now)-3,y:0,width:6,height:16,class:'kn-here'}));
  return chart;
}

export function knowledgeDesk(panel,{current,compare,guidance,edit,base,rows,medium,active}){
  const ui=k=>panel.querySelector('[data-kn-'+k+']');
  const desk=ui('desk');
  const facts=structuredClone(current?.knowledge??[]);
  const saved=structuredClone(current);
  const history=[saved,compare].filter(Boolean);
  const inputs=['actor','fact','goal','cue','source',...knowledgeSlots];
  let ask;
  let index=0;
  const item=()=>facts[index];
  const notices=new Map(guidance.map(r=>[r.pick,r]));
  const label=r=>(r.actor.trim()||'Character')+' · '+(r.fact.trim()||'New fact');
  const valid=r=>r&&!r.issue&&(r.medium==='all'||r.medium===medium());
  function showRef(){
    const field=ui('link'),source=item().source;
    field.replaceChildren();
    if(!source)return;
    const record=notices.get(source);
    if(!valid(record))field.append(text('small','Earlier guidance changed or belongs to another format. Review the link.'));
    const link=text('a',record?'Open '+record.name+' · v'+record.version+' ↗':'Review continuity ↗');
    link.href=base+'/continuity'+(record?'?ref='+record.id:'');
    link.target='_blank';
    link.rel='noopener';
    field.append(link);
  }
  function updateTotal(){
    const order=orderOf(rows());
    const checks=facts.filter(r=>{
      const {mismatch,uncertain}=knowledgeAt(r,order,medium());
      return mismatch||uncertain||r.source&&!valid(notices.get(r.source));
    });
    const summary=facts.length+' '+(facts.length===1?'fact':'facts');
    ui('total').textContent=facts.length?summary+(checks.length?' · '+checks.length+' to check':''):'Trace a reveal';
  }
  function walk(){
    const position=Number(ui('cursor').value)-1;
    const steps=rows();
    const row=item();
    const order=orderOf(steps);
    const {full,skip}=knowledgeAt(row,order,medium(),position);
    ui('beat').textContent=position===steps.length?'After the last beat':at(steps[position],position);
    ui('before').disabled=position<=0;
    ui('after').disabled=position>=steps.length;
    const read=ui('read');
    read.replaceChildren();
    ui('cursor').setAttribute('aria-valuetext',ui('beat').textContent);
    function lane(label,value,when){
      const p=document.createElement('p');
      const status=text('strong',value===null?'Undecided':value?'Knows':'Doesn’t know');
      status.dataset.seen=value?'yes':'no';
      const moment=when==='unknown'?'Undecided':when==='opening'?'From the start':
        when==='hidden'?'Stays hidden':'After beat '+(order.get(when)+1);
      p.append(text('span',label),status,rail(when,order,position),text('small',moment));
      read.append(p);
    }
    lane(row.actor.trim()||'Character',full.actor,row.character);
    lane(audienceName(medium()),full.other,row.audience);
    if(skip)lane('Player after Skip',skip.other,row.skip==='same'?row.audience:row.skip);
  }
  function compareWith(old,now){
    const row=item();
    const fact=old.knowledge.find(r=>r.id===row.id);
    if(!fact||fact.actor!==row.actor||fact.fact!==row.fact||fact.decision!==row.decision||old.medium!==medium())return;
    const then=knowledgeAt(fact,orderOf(old.steps),old.medium);
    if(then.full.state===now.full.state&&then.skip?.state===now.skip?.state&&then.position===now.position)return;
    const name=old===saved?'Saved order':'Compared order';
    const prefix=name+' · '+old.title+' v'+old.version+' · Beat '+(then.position+1);
    const detail=describeState(then.full,medium())+(then.skip?' · After Skip · '+describeState(then.skip,'game'):'');
    ui('difference').append(text('strong',prefix),text('p',detail));
  }
  function result(){
    const row=item(),steps=rows();
    const now=knowledgeAt(row,orderOf(steps),medium());
    const {full,skip,position,mismatch,uncertain}=now;
    const output=ui('result');
    output.dataset.check=mismatch||uncertain?'yes':'no';
    output.replaceChildren(text('strong',at(steps[position],position)));
    ui('jump').textContent=(mismatch?'Check the reveal':uncertain?'Review timing':'At the decision')+' ↓';
    const line=(label,outcome,kind)=>{
      const message=outcome.match===false?' · Check intent':outcome.match?' · As intended':'';
      output.append(text('p',label+' · '+describeState(outcome,kind)+message));
    };
    line(gameMedium(medium())?'Watch':'On entry',full,medium());
    if(skip){
      line('Skip',skip,'game');
      if(skip.other!==full.other&&full.other!==null&&skip.other!==null)
        output.append(text('p',skip.other?'Skipping reveals this sooner. Check for a spoiler.':
          'Skipping hides the clue. If the choice depends on it, repeat it in play before the choice.'));
      if(row.cue.trim())output.append(text('p','Check in play · '+row.cue));
    }
    if(uncertain)output.append(text('p','Set when the fact becomes available or leave it undecided.'));
    ui('difference').replaceChildren();
    for(const old of history)compareWith(old,now);
    const stale=row.source&&!valid(notices.get(row.source));
    const ready=ask&&!stale&&matches(row.id)&&saved.latest===saved.id&&steps.length===saved.steps.length&&
      saved.steps.every((step,i)=>step.key===steps[i].key&&step.title===steps[i].title&&
        step.detail===steps[i].detail&&step.needs===steps[i].needs);
    ui('ask').hidden=!ready;
    ui('advice').textContent=ready?'Review a private invitation. You choose what to share.':
      stale?'Review the earlier continuity link before inviting readers.':steps.length>1?'Save this order and fact to invite readers.':'';
    walk();
  }
  function controls(){
    const row=item();
    const steps=rows();
    for(const key of knowledgeSlots){
      const select=ui(key);
      select.replaceChildren();
      if(key==='skip')select.add(new Option('Same as when watching','same'));
      if(key!=='decision'){
        select.add(new Option('Undecided','unknown'));
        select.add(new Option('Before the first beat','opening'));
        select.add(new Option('Stays hidden','hidden'));
      }
      for(const [i,step] of steps.entries())
        select.add(new Option((key==='decision'?'':'After ')+at(step,i),step.key));
    }
    const source=ui('source');
    source.replaceChildren(new Option('No link',''));
    for(const ref of guidance)if(valid(ref))
      source.add(new Option(ref.name+' · v'+ref.version,ref.pick));
    if(row.source&&!valid(notices.get(row.source)))source.add(new Option('Review earlier link',row.source));
    for(const key of inputs)ui(key).value=row[key]??'';
    const shared=gameMedium(medium());
    ui('play').hidden=!shared&&!orderOf(steps).has(row.skip);
    ui('other').hidden=shared;
    ui('cursor').max=String(steps.length+1);
    ui('cursor').value=String(steps.findIndex(s=>s.key===row.decision)+1);
    showRef();
    result();
  }
  function refresh(){
    updateTotal();
    if(!desk.open)return;
    ui('index').hidden=ui('remove').hidden=ui('work').hidden=!facts.length;
    ui('add').disabled=facts.length>=knowledgeLimit;
    const pick=ui('pick');
    pick.replaceChildren(...facts.map((row,i)=>new Option(label(row),String(i))));
    if(facts.length){
      pick.value=String(index);
      controls();
    }
  }
  function update(message=''){
    edit();ui('status').textContent=message;
  }
  for(const key of inputs)ui(key).addEventListener('input',()=>{
    const row=item();
    row[key]=ui(key).value||(key==='source'?null:'');
    if(key==='source')showRef();
    if(key==='decision')ui('cursor').value=String(rows().findIndex(s=>s.key===row.decision)+1);
    ui('pick').options[index].textContent=label(row);
    update();updateTotal();result();
  });
  ui('pick').onchange=()=>{
    index=Number(ui('pick').value);
    ui('status').textContent='';
    controls();
  };
  ui('add').onclick=()=>{
    if(facts.length>=knowledgeLimit)return;
    facts.push({id:requestId(),actor:'',fact:'',decision:active().key,character:'unknown',audience:'unknown',
      skip:'unknown',goal:'open',source:null,cue:''});
    index=facts.length-1;
    update('Save the outline to keep this fact.');
    refresh();
    ui('actor').focus();
  };
  ui('remove').onclick=()=>{
    if((item().actor||item().fact||item().source||item().cue)&&!window.confirm('Remove this fact from the draft? Earlier versions will keep it.'))return;
    facts.splice(index,1);
    index=Math.max(0,index-1);
    update('Removed from this draft.');refresh();ui('add').focus();
  };
  ui('cursor').oninput=walk;
  ui('before').onclick=()=>{ui('cursor').stepDown();walk();};
  ui('after').onclick=()=>{ui('cursor').stepUp();walk();};
  ui('reset').onclick=()=>{
    ui('cursor').value=String(orderOf(rows()).get(item().decision)+1);walk();
  };
  ui('jump').onclick=()=>{
    ui('headline').focus({preventScroll:true});
    ui('headline').scrollIntoView({block:'center'});
  };
  ui('edit').onclick=()=>ui('actor').focus();
  desk.ontoggle=refresh;
  function check(){
    const at=facts.findIndex(row=>!row.actor.trim()||!row.fact.trim());
    if(at<0)return true;
    index=at;desk.open=true;
    refresh();
    ui('status').textContent='Name the character and fact or remove this observation.';
    ui(item().actor.trim()?'fact':'actor').focus();
    return false;
  }
  function uses(key){
    return facts.some(row=>knowledgeSlots.some(k=>row[k]===key));
  }
  function matches(id){
    const fact=facts.find(row=>row.id===id);
    return !!fact&&saved?.medium===medium()&&JSON.stringify(fact)===JSON.stringify(saved.knowledge.find(row=>row.id===id));
  }
  function follow(id){
    const next=facts.findIndex(row=>row.id===id);
    if(next<0)return;
    index=next;
    desk.open=true;
    refresh();
    ui('headline').scrollIntoView({block:'center'});
    ui('headline').focus({preventScroll:true});
  }
  ui('ask').onclick=()=>{
    const error=ask(item().id);
    if(error)ui('advice').textContent=error;
  };
  return {refresh,check,facts,uses,matches,follow,onFact:callback=>{ask=callback;}};
}
