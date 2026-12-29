import {variationDesk} from '../workspace/study-pair.mjs';
import {studyReview} from '../workspace/study-client.mjs';
import {studies,defaults,verify} from './checks.mjs';
import {draw,el} from './visuals.mjs';
import {offerSettings} from '../workspace/guide-settings.mjs';

function start(root){
  const info=JSON.parse(root.dataset.ruleLab);
  const {key,saved}=info,study=studies[key];
  const get=name=>root.querySelector(`[data-rl="${name}"]`);
  const input=name=>root.querySelector(`[data-rl-input="${name}"]`);
  const initial=info.baseline?.settings??saved?.settings??defaults(key);
  const values=()=>Object.fromEntries(study.fields.map(f=>[f.name,f.min===undefined?input(f.name).value:input(f.name).valueAsNumber]));
  const replace=get('replace'),answer=get('answer'),feedback=get('error');
  let trial,position;
  const form=studyReview(root,info,()=>trial,'rules');
  const versions=variationDesk(root,study.fields,()=>trial,values=>{
    for(const f of study.fields)input(f.name).value=values[f.name];
    if(answer)answer.open=false;
    if(get('share'))get('share').checked=false;
    refresh(position);
  },form,{
    steps:true,source:get('demo'),
    check:settings=>verify(key,settings),last:item=>item.timeline.length-1,
    label:(item,n)=>'Step '+(n+1)+' · '+item.timeline[n].label,
    paint(target,item,n){
      const caption=draw(item,n,target,document.createElement('div'));
      for(const button of target.querySelectorAll('button'))button.disabled=true;
      target.append(el('p','rl-outcome',caption));
    },
    redraw:()=>show(position)
  });
  function review(){versions.sync();form.review();}
  function show(at){
    const {timeline}=trial,last=timeline.length-1;
    position=Math.min(last,Math.max(0,at));
    const pos=get('position');
    get('transport').hidden=last===0;
    pos.max=last;
    pos.value=position;
    pos.setAttribute('aria-valuetext',timeline[position].label+' · '+(position+1)+' of '+(last+1));
    get('step').value=(position+1)+' / '+(last+1);
    get('back').disabled=!position;
    get('next').disabled=position===last;
    get('caption').textContent=draw(trial,position,get('demo'),get('actions'));
    versions.paint(position);
  }
  function refresh(at){
    replace.checked=false;
    feedback.textContent='';
    const stats=get('stats');
    stats.replaceChildren();
    try{trial=verify(key,values());}
    catch(error){
      trial=null;
      get('demo').replaceChildren(el('p','','Your preview will return when all settings are valid.'));
      get('verdict').textContent='Check settings';
      get('actions').replaceChildren();
      get('transport').hidden=true;
      get('caption').textContent='';
      get('result').textContent='';
      if(answer)answer.hidden=true;
      feedback.textContent=error.message;
      return review();
    }
    const {title,result,stats:rows,proof}=trial;
    get('verdict').textContent=title;
    get('result').textContent=result;
    for(const [label,value] of rows){
      const item=el('div');
      item.append(el('small','',label),el('strong','',value));
      stats.append(item);
    }
    if(answer){
      answer.hidden=!proof;
      get('solution').textContent=proof;
    }
    review();
    show(at??(['puzzle','racing'].includes(key)?trial.timeline.length-1:0));
  }
  function restore(){
    for(const [name,value] of Object.entries(initial))input(name).value=value;
    form.reset();
    if(answer)answer.open=false;
    refresh();
  }
  function change(field,value){
    const target=input(field);
    if(value.length>target.maxLength){
      feedback.textContent='Shorten '+study.fields.find(f=>f.name===field).label+' before adding more.';
      return;
    }
    const at=field==='blocked'?position:undefined;
    target.value=value;
    form.changed();
    refresh(at);
  }
  function interact(event){
    const b=event.target.closest('button[data-task]');
    if(!b||form.busy()||!trial||b.disabled)return;
    const {task,param}=b.dataset;
    if(task==='go')return show(Number(param));
    const {settings}=trial;
    if(task==='tile'){
      const walls=new Set(settings.blocked.split(' ').filter(Boolean));
      if(walls.has(param))walls.delete(param);
      else walls.add(param);
      return change('blocked',[...walls].sort().join(' '));
    }
    const puzzle=key==='puzzle';
    const moves=(puzzle?settings.attempt.replaceAll(' ','').split(''):settings.events.split(' ')).slice(0,position);
    if(task==='undo')moves.pop();
    if(task==='clear')moves.length=0;
    if(task==='press'||task==='cross')moves.push(param);
    change(puzzle?'attempt':'events',moves.join(' '));
  }
  get('demo').onclick=interact;
  get('actions').onclick=interact;
  get('position').oninput=e=>show(Number(e.target.value));
  get('back').onclick=()=>show(position-1);
  get('next').onclick=()=>show(position+1);
  get('restore').onclick=restore;
  if(answer)get('try').onclick=()=>change('attempt',trial.proof);
  for(const f of study.fields)input(f.name).oninput=()=>{form.changed();refresh();};
  offerSettings(root,()=>trial?[[study.title,trial.stats.map(([label,value])=>label+' '+value).join(' · ')]]:[]);
  restore();
  versions.resume();
  get('shell').disabled=false;
}
const root=document.querySelector('[data-rule-lab]');
if(root)start(root);
