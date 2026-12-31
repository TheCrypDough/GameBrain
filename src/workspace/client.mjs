import {preciseControls,preciseEdited} from './precise-client.mjs';
import {correctBrief} from './correction-client.mjs';
import {playbackRequests} from './playback-client.mjs';
import {tryOnScreen} from './cue-client.mjs';
import {compareInputs} from './brief-check-client.mjs';
import {connectionPicker} from './connections/picker.mjs';
import {crewPreview} from './connections/preview.mjs';
import {sceneAssignment} from '../scene-assignment.mjs';
import {invite,carryMeeting} from './meeting-client.mjs';
import {choiceEditor} from './choice-client.mjs';
import {combineReplies} from './collect-client.mjs';
import {lineupEditors} from './lineup-editors-client.mjs';
import {fieldCheckClient} from './check-client.mjs';
import {newPatternRun} from './pattern-client.mjs';
import {handoffReviewClient} from './transfer-review-client.mjs';
import {producerRoom} from './producer-client.mjs';
import {studioCallClient} from './studio-call-client.mjs';
import {reviewLeads} from './lead-reviews-client.mjs';
import {savedCrews} from './crew-history-client.mjs';
import {crewDeskClient} from './crew-desk-client.mjs';
import {connectDesk} from './crew-work-client.mjs';
import {staffDesk} from './staff-client.mjs';
import {setupLineup} from './lineup-client.mjs';
import {earlierCelJob,targetLine,validTarget} from '../cels/target.mjs';
import {connectCritique} from './critique-client.mjs';
import {writeCopy} from './write-copy.mjs';
import {reviewDeliveries} from './deliveries.mjs';

const root=document.querySelector('[data-workspace]');
const $=(label,parent=root)=>parent.querySelector('[data-ws-'+label+']');
const base=root.dataset.workspace;
const path=base+'/workspace';
const text=(node,value)=>{node.textContent=value;return node;};
function element(tag,value,cls){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(value!==undefined)text(node,value);
  return node;
}
function button(name,callback){
  const b=element('button',name);
  b.type='button';
  b.addEventListener('click',callback);
  return b;
}
function link(name,path){
  const anchor=element('a',name);
  anchor.href=path;
  return anchor;
}
const issue=(field,error)=>text(field,error?.message||'Try again after reconnecting to Studio.');
async function request(url,data){
  const response=await fetch(url,{headers:{accept:'application/json'},...(data&&{
    method:'POST',body:new URLSearchParams({data:JSON.stringify(data)})})});
  if(!response.headers.get('content-type')?.includes('application/json')){
    throw new Error('Reopen Studio to check your sign-in. Keep this tab to preserve your edits.');
  }
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Review the selected fields.');
  return result;
}

const step=root.querySelector('[data-ln-stage]');
const attached=step?{stage:JSON.parse(step.dataset.lnStage)}:{};
const parts=$('parts');
const selectedParts=()=>[...root.querySelectorAll('[data-ws-line]:checked')];
const earlier=()=>selectedParts().map(input=>input.dataset.wsLine);
function handoff(){
  const take=selectedParts().map(input=>input.value);
  return take.length?{take}:{};
}
function watchParts(change){
  if(!parts)return;
  const inputs=[...parts.querySelectorAll('[data-ws-line]')];
  function render(){
    const selected=selectedParts();
    for(const item of inputs)item.disabled=!item.checked&&selected.length>=6;
    for(const label of parts.querySelectorAll('[data-ws-using]')){
      const count=label.closest('details').querySelectorAll('[data-ws-line]:checked').length;
      text(label,count?' · '+count+' selected':'');
    }
    text($('selection'),selected.length?selected.length+' of 6 fields included for every recipient':'No earlier fields included.');
    $('clear-parts').hidden=!selected.length;
    $('included').replaceChildren(...earlier().map(line=>element('li',line,'ws-pre')));
  }
  parts.onchange=()=>{render();change();};
  $('clear-parts').onclick=()=>{
    for(const item of inputs)item.checked=false;
    render();change();
    parts.querySelector('summary').focus();
  };
  render();
}
function lockParts(lock){
  if(parts)parts.inert=lock;
}

function setupExcerpt(field,changed){
  if($('excerpt'))$('excerpt').onclick=()=>{
    const src=$('source');
    const excerpt=src.value.slice(src.selectionStart,src.selectionEnd).trim();
    if(!excerpt||excerpt.length>field.maxLength){
      text($('help'),'Highlight 1 to '+field.maxLength+' characters first.');
      return;
    }
    const next=[field.value.trimEnd(),excerpt].filter(Boolean).join('\n');
    if(next.length>field.maxLength){
      text($('help'),'That would exceed the request limit. Shorten it or choose a smaller passage.');
      return;
    }
    text($('help'),'Copied your selection to the request below.');
    field.value=next;
    field.focus();changed();
  };
}

function assignOne(form){
  const text=form.querySelector('textarea');
  const max=Number(form.dataset.wsMax);
  const purpose=form.querySelector('[data-ws-purpose]');
  const panel=$('keep',form);
  const {settings,limit,confirmed,guide}=JSON.parse($('choices',form).dataset.wsChoices);
  const kept=choiceEditor(panel,refresh);
  kept.mount(settings,limit,confirmed);
  const jobs=[[form.dataset.wsSolo,settings[0]?.job]];
  const answer=purpose?preciseControls(form,purpose,refresh):()=>({valid:true,selection:{}});
  const starters=$('starters',form);
  const withPrompt=button=>[text.value,button.querySelector('span').textContent].filter(Boolean).join('\n');
  if(starters)for(const button of starters.querySelectorAll('[data-ws-starter]')){
    button.onclick=()=>{
      const next=withPrompt(button);
      if(text.disabled||text.readOnly||next.length>text.maxLength)return;
      text.setRangeText(next,0,text.value.length,'end');
      text.dispatchEvent(new Event('input',{bubbles:true}));
      text.focus();
    };
  }
  function refresh(){
    const teach=purpose?.value==='teach';
    const {job,kind,valid,selection}=answer();
    const {reference,optionA,optionB}=selection.need??{};
    const work=!kind&&!teach;
    if(starters){
      starters.hidden=purpose.value!=='make';
      for(const button of starters.querySelectorAll('[data-ws-starter]')){
        const long=withPrompt(button).length>text.maxLength;
        button.disabled=long;
        button.title=long?'Shorten your request to add this starting point.':'';
      }
      $('short',starters).hidden=!starters.querySelector('[data-ws-starter]:disabled');
    }
    const selected=sceneAssignment(form.dataset.wsSolo,text.value.trim(),guide.related);
    const check=selected?.test??guide.check;
    if(work)$('lesson-work').querySelector('h3 + p').textContent=check;
    for(const name of ['summary','lesson']){
      $(name+'-work').hidden=!work;
      $(name+'-teach').hidden=!teach;
    }
    if(purpose){
      for(const key of ['make','choice','compare','frame','review'])$('lesson-'+key).hidden=purpose.value!==key;
      $('summary-focused').hidden=!kind;
      $('summary-focused').textContent=job??(purpose.value==='compare'?'Choose two alternatives.':purpose.value==='review'?'Name what must stay fixed.':'Set the timing for your question.');
    }
    const problem=work?kept.refresh(text.value.trim(),jobs):valid?'':purpose.value==='compare'?'Enter two distinct one-line options.':purpose.value==='review'?'Enter the fixed case on one line.':'Enter the frame count and rate to preview the request.';
    if(!work)panel.hidden=true;
    $('leave',form).hidden=work||!kept.lines().length;
    const notes=kind?[optionA&&'Keep · '+purpose.dataset.person+' · Option A · '+optionA,optionB&&'Keep · '+purpose.dataset.person+' · Option B · '+optionB,
      reference&&'Keep · '+purpose.dataset.person+' · Fixed case · '+reference,kind.goal,kind.test,purpose.dataset.person+' · '+job].filter(Boolean).join('\n'):
      teach?purpose.dataset.teaching:[guide.goal,check,guide.job].join('\n');
    const msg=valid?[text.value.trim(),...earlier(),...(work?kept.lines():[]),notes].filter(Boolean).join('\n'):'';
    $('preview').textContent=msg;
    $('size').textContent=msg.length+' / '+max;
    for(const b of form.querySelectorAll('button[value]'))b.disabled=!!problem||msg.length>max;
    form.querySelector('[role=alert]').textContent=problem||(msg.length>max?'Remove a field or shorten the request by '+(msg.length-max)+' characters.':'');
    return !problem&&msg.length<=max;
  }
  setupExcerpt(text,refresh);
  watchParts(refresh);
  form.oninput=refresh;
  if(purpose)purpose.onchange=refresh;
  refresh();
  text.readOnly=false;
  const controls=()=>[text,...form.querySelectorAll('input,button,select')];
  let saved=false;
  window.addEventListener('beforeunload',event=>{
    if(!saved&&(JSON.stringify(kept.selection().keep??[])!==JSON.stringify(confirmed??[])||text.value!==text.defaultValue||purpose&&!purpose.selectedOptions[0].defaultSelected||preciseEdited(form)||[...root.querySelectorAll('[data-ws-line]')].some(el=>el.checked!==el.defaultChecked))){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{
    if(!event.persisted)return;
    if(saved){location.reload();return;}
    lockParts(false);
    for(const node of controls())node.disabled=false;
    refresh();
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(text.disabled||!refresh())return;
    const draft=event.submitter?.value==='draft';
    const plan={key:'solo',role:form.dataset.wsSolo,brief:text.value,...(purpose?.value==='teach'?{teach:true}:purpose&&purpose.value!=='work'?answer().selection:kept.selection()),...handoff()};
    lockParts(true);
    for(const node of controls())node.disabled=true;
    try{
      const {id}=await request(path+'/save',{request:root.dataset.wsId,parent:form.dataset.wsParent||null,plan,...attached});
      saved=true;
      location.assign(draft?base+'/canvas?studioWork=workflow.'+id+'#independent':path+'/'+id);
    }catch(error){
      lockParts(false);
      for(const node of controls())node.disabled=false;
      refresh();
      issue(form.querySelector('[role=alert]'),error);
    }
  });
}

function protect(form){
  const fields=[...form.querySelectorAll('[data-lock]')];
  const max=Number(form.dataset.limit);
  const save=form.querySelector('[type=submit]');
  const alert=form.querySelector('[role=alert]');
  const clean=el=>el.value.trim().replace(/\s+/gu,' ');
  const changed=()=>fields.some(el=>el.value!==(el.dataset.initial??el.defaultValue));
  let saved=false;
  function preview(){
    const used=fields.filter(el=>clean(el));
    for(const row of form.querySelectorAll('details')){
      const count=used.filter(el=>row.contains(el)).length;
      text($('held',row),count?' · '+count+' fixed':'');
    }
    const left=Number(form.dataset.room)-used.reduce((n,el)=>n+el.dataset.prefix.length+clean(el).length+1,0);
    const outside=used.find(el=>el.dataset.choices&&!el.dataset.choices.split(',').includes(el.value));
    const issues=outside?'Choose '+outside.dataset.choices.split(',').join(', ')+' for '+outside.closest('label').querySelector('strong').textContent+'.':
      used.length>max?'Limit the fixed fields to '+max+'.':
      left<0?'Shorten the decisions by '+(-left)+' characters.':
      used.some(el=>el.value!==clean(el))?'Use a single line, with one space between words and none at the ends.':'';
    text($('space'),used.length+' of '+max+' fields · '+Math.max(0,left)+' characters remaining in the brief');
    text(alert,issues);
    save.disabled=!!issues||!changed();
    return !save.disabled;
  }
  form.oninput=preview;
  $('reset-locks').onclick=()=>{form.reset();preview();};
  preview();
  window.addEventListener('beforeunload',event=>{
    if(!saved&&changed()){
      event.preventDefault();event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&saved)location.reload();
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert||!preview())return;
    const values=fields.filter(el=>clean(el)).map(el=>[el.dataset.owner,el.dataset.lock,el.value]);
    form.inert=true;
    try{
      const {id}=await request(path+'/save',{parent:form.dataset.wsProtect,request:root.dataset.wsId,plan:{key:'decisions',values}});
      saved=true;
      location.assign(path+'/'+id+'#creator-fields');
    }catch(error){form.inert=false;issue(alert,error);}
  };
}

function connectCrew(form){
  const rows=[...form.querySelectorAll('[data-ws-recipient]')];
  const inputs=[...form.querySelectorAll('input')];
  const save=form.querySelector('[type=submit]');
  const alert=form.querySelector('[role=alert]');
  let saved=false;
  function draw(){
    let error='';
    for(const row of rows){
      const checked=[...row.querySelectorAll('input:checked')];
      const used=checked.reduce((sum,node)=>sum+Number(node.dataset.size),0);
      for(const el of row.querySelectorAll('input'))el.disabled=!el.checked&&checked.length>=3;
      const long=used>Number(form.dataset.budget);
      if(long)error='Choose shorter fields for the highlighted person.';
      row.classList.toggle('ws-over',long);
      const reason=$('reason',row);
      if(reason)reason.hidden=!!row.querySelector('input[data-suggested]:not(:checked),input:not([data-suggested]):checked');
      text($('receives',row),(checked.map(el=>el.dataset.via).join(', ')||'No earlier drafts')+(long?' · Too long':''));
    }
    $('reset-sequence').hidden=inputs.every(el=>el.checked===el.defaultChecked);
    text(alert,error);
    save.disabled=!!error;
    return !error;
  }
  form.onchange=draw;
  $('use-suggested')?.addEventListener('click',()=>{
    for(const el of inputs)el.checked=el.hasAttribute('data-suggested');
    draw();
  });
  $('reset-sequence').onclick=()=>{
    for(const el of inputs)el.checked=el.defaultChecked;
    draw();
  };
  $('clear-sequence').onclick=()=>{
    for(const el of inputs)el.checked=false;
    draw();
  };
  draw();
  window.addEventListener('beforeunload',event=>{
    if(!saved&&inputs.some(el=>el.checked!==el.defaultChecked)){
      event.preventDefault();event.returnValue=true;
    }
  });
  window.addEventListener('pageshow',event=>{
    if(event.persisted&&saved)location.reload();
  });
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.inert||!draw())return;
    const passes=inputs.filter(el=>el.checked).map(el=>JSON.parse(el.value));
    form.inert=true;
    try{
      const {id}=await request(path+'/save',{parent:form.dataset.wsSequence,request:root.dataset.wsId,
        plan:{key:'sequence',passes}});
      saved=true;
      location.assign(path+'/'+id);
    }catch(error){
      form.inert=false;
      issue(alert,error);
    }
  };
}

function record(form){
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const fields=new FormData(form),action=$('decide');
    action.disabled=true;
    try{
      await request(location.pathname+'/decide',{base:form.dataset.wsDecision||null,state:fields.get('state'),
        result:fields.get('result'),revisionId:fields.get('revisionId')||null});
      location.hash='creator-decision';
      location.reload();
    }catch(error){
      issue(form.querySelector('[role=alert]'),error);
      action.disabled=false;
    }
  });
}
const clean=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const filter=value=>{
  const terms=clean(value).split(' ').filter(Boolean);
  return haystack=>terms.every(term=>haystack.includes(term));
};

function toolSearch(input){
  const groups=[...root.querySelectorAll('.ws-folds details')].map(group=>({
    group,links:[...group.querySelectorAll('a')].map(a=>[a,clean(a.textContent+' '+a.dataset.wsTerms+' '+group.firstElementChild.textContent)])
  }));
  input.oninput=()=>{
    const test=filter(input.value);
    let total=0;
    for(const {group,links} of groups){
      const active=links.filter(([a,terms])=>!(a.hidden=!test(terms))).length;
      total+=active;
      group.open=active>0&&Boolean(input.value);
      group.hidden=!active;
      text(group.querySelector('span'),active);
    }
    text($('tool-count'),input.value?total?total+' matching tools':'No matching tools. Try a shorter term.':'');
  };
}

let catalogRequest;
const getCatalog=()=>catalogRequest??=request(path+'/catalog');
async function compose(){
  const status=$('status'),field=root.querySelector('#ws-intent'),browse=root.querySelectorAll('[data-ws-browse]');
  let catalog;
  try{catalog=await getCatalog();}
  catch(error){issue(status,error);return;}
  const {limit,characters,people,workflows}=catalog;
  const person=new Map(people.map(r=>[r.id,r]));
  const inventory=new Map(workflows.map(w=>[w.key,w]));
  const picker=$('dialog'),group=$('group'),query=$('filter'),matches=$('match');
  const editor=$('editor'),plan=$('plan'),lead=$('lead'),list=$('jobs'),add=$('add');
  const choices=document.createElement('select');
  const areas=new Map();
  const option=r=>new Option(r.name,r.id);
  const pool=people.filter(r=>!r.lead).concat(people.filter(r=>r.lead));
  for(const r of pool){
    if(r.lead)lead.add(option(r));
    const channel=r.lead?'Leads':r.team;
    if(!areas.has(channel)){
      const group=document.createElement('optgroup');
      group.label=channel;
      choices.append(group);
      areas.set(channel,group);
    }
    areas.get(channel).append(option(r));
  }
  const parent=$('parent')?.dataset.wsParent??null;
  // Keep edited lineups local to this tab. Refinding a crew for the same
  // brief, even after exploring another workflow, must not erase them.
  const connections=connectionPicker($('connect-start'));
  const kept=choiceEditor($('keep'),changed);
  const drafts=new Map();
  const draftId=key=>JSON.stringify([key,field.value.trim()]);
  let current=null,serial=0,dirty=false;
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  let withPerson=$('with')?.dataset.wsWith;
  const labels=workflows.map(w=>[w,clean([w.title,w.terms,...w.roles,...w.ids.map(id=>person.get(id).aliases)].join(' '))]);
  function focusPerson(id){
    withPerson=id;
    $('with').dataset.wsWith=id??'';
    $('with').hidden=!id;
    text($('who'),id?'With '+person.get(id).name:'');
    if(id){query.value='';group.value='';}
    show();query.focus();
  }
  $('clear-person').onclick=()=>focusPerson(null);
  const preview=crewPreview({picker,person,base,focusPerson,choose,matches});
  for(const name of [...new Set(workflows.map(w=>w.group))].sort())group.add(new Option(name,name));
  function show(){
    const test=filter(query.value);
    const results=labels.filter(([w,terms])=>(!withPerson||w.ids.includes(withPerson))&&
      (!group.value||w.group===group.value)&&test(terms));
    matches.replaceChildren(...results.map(([w])=>{
      const b=button('',()=>{picker.close();void choose(w.key);});
      b.dataset.wsPick=w.key;
      b.append(element('span',w.group),element('strong',w.title),element('small',w.goal));
      const row=element('div',undefined,'ws-option');
      const inspect=button('Crew · '+w.ids.length,()=>preview(w,withPerson,inspect));
      inspect.dataset.wsCrew=w.key;
      inspect.setAttribute('aria-label','Preview crew for '+w.title);
      row.append(b,inspect);
      return row;
    }));
    matches.scrollTop=0;
    text($('results'),results.length?results.length+' of '+labels.length+' workflows':'No workflow found. Try a shorter phrase or look in Team.');
    $('council').hidden=!!withPerson||!!query.value&&!test('council of judges improvement council revision review');
  }
  query.oninput=show;
  group.onchange=show;
  query.onkeydown=event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();picker.close();return;}
    if(event.key==='Enter')matches.querySelector('button')?.click();
    if(event.key==='ArrowDown'){event.preventDefault();matches.querySelector('button')?.focus();}
  };
  $('close').onclick=()=>picker.close();
  function open(){
    show();picker.showModal();query.focus();query.select();
  }
  for(const b of browse){b.hidden=!!step;b.onclick=open;}
  for(const b of root.querySelectorAll('[data-ws-key]'))b.onclick=()=>void choose(b.dataset.wsKey);

  function drawingPlan(){
    if(current.key!=='cel'||!$('fixed').checked)return {};
    const last=$('last').value,frames=$('frames').value;
    return {timing:{count:Number($('poses').value),fps:Number($('rate').value),last:last===''?null:Number(last),...(frames!==''&&{frames:Number(frames)})}};
  }
  function planIssue({timing,jobs}){
    if(!timing)return '';
    if(!validTarget(timing))return 'Check the frame rate and allow at least one frame per drawing after reserving any last hold.';
    const job=new Map(jobs).get('cel-animator');
    if(![$('timing').dataset.wsTiming,earlierCelJob].includes(job))
      return 'Use the Cel Animator’s original assignment or turn off the drawing count.';
    return '';
  }
  function values(){
    return {...drawingPlan(),...kept.selection(),...handoff(),...connections.selection(),key:current.key,lead:lead.value,brief:field.value.trim(),goal:$('goal').value.trim(),test:$('test').value.trim(),
      jobs:[...list.children].map(row=>[row.querySelector('select').value,row.querySelector('textarea').value.trim()])};
  }
  function message(p){
    return [p.brief,targetLine(p.timing),...earlier(),...kept.lines(),p.goal,p.test,...p.jobs.map(([id,ask])=>person.get(id).name+' · '+ask)].filter(Boolean).join('\n');
  }
  function refresh(){
    if(!current)return;
    const data=values();
    $('timing').hidden=current.key!=='cel';
    $('target').hidden=!data.timing;
    for(const k of ['poses','rate','frames','last'])$(k).disabled=!data.timing;
    const ids=[data.lead,...data.jobs.map(([id])=>id)];
    const queue=current.requested.filter(id=>!ids.includes(id));
    connections.refresh(data);
    const invalidChoice=kept.refresh(data.brief,data.jobs);
    const preview=message(data);
    const space=current.space;
    const more=space?Math.max(preview.length-space.team,data.brief.length-space.brief):0;
    const lacks=space&&!data.jobs.some(([role,job])=>role===space.role&&job===space.job);
    $('space').hidden=!space||!lacks&&more<=0;
    if(!$('space').hidden)text($('space'),lacks?'A task needed for the suggested handoff changed. Choose the connection in Producer room.':
      'The suggested handoff needs room for the full reply. Shorten the brief or team instructions by '+more+
      ' characters here, or plan the steps independently.');
    const count=data.jobs.length;
    add.disabled=count>=limit;
    $('lead-link').href=base+'/team/'+lead.value;
    text($('count'),count+' of '+limit+' contributors');
    text($('question'),preview);
    text($('length'),preview.length+' / '+characters+' characters');
    text($('queue'),queue.length?'Not on this step · '+queue.map(id=>person.get(id).name).join(', '):'');
    const problem=count<2?'Add a second person to make a handoff.':new Set(ids).size!==ids.length?
      'Each person can take one seat. Change the repeated name.':
      invalidChoice?invalidChoice:preview.length>characters?'Shorten the message by '+(preview.length-characters)+' characters.':planIssue(data);
    $('save').disabled=!!problem;
    $('prepare').disabled=!!problem;
    text($('failure'),problem);
    for(const [i,row] of [...list.children].entries()){
      const role=person.get(data.jobs[i][0]);
      const job=data.jobs[i][1];
      const usual=current.standard[role.id];
      const earlier=data.key==='cel'&&role.id==='cel-animator'&&job===earlierCelJob;
      const fields=job===usual?.trial?.job?usual.trial.fields:
        usual&&(earlier||job===usual.job)?usual.fields:job===role.purpose||job===usual?.prior?role.fields:'Open draft · Why it works';
      text($('return',row),fields);
      text($('counter',row),String(i+1).padStart(2,'0'));
      $('up',row).disabled=i===0;
      $('down',row).disabled=i===count-1;
      $('member',row).setAttribute('aria-label','Contributor '+(i+1));
      $('ask',row).setAttribute('aria-label','Assignment for '+role.name);
      for(const [action,label] of [['up','Move up'],['down','Move down'],['remove','Remove']]){
        $(action,row).setAttribute('aria-label',label+' '+role.name);
      }
    }
    return !problem;
  }
  function changed(){dirty=true;refresh();}
  watchParts(changed);
  field.oninput=()=>{$('footage').hidden=true;changed();};
  plan.oninput=changed;
  lead.onchange=changed;

  function assignment(id,ask){
    const row=element('li');
    const counter=element('span','','ws-counter');
    counter.dataset.wsCounter='';
    const body=element('div');
    const member=choices.cloneNode(true);
    member.dataset.wsMember='';
    member.value=id;
    const work=element('textarea');
    work.dir='auto';work.required=true;work.maxLength=240;work.rows=2;
    work.dataset.wsAsk='';work.value=ask;
    const note=element('details'),hint=element('summary');
    const craft=element('p'),profile=link('Meet this specialist ↗',base+'/team/'+id);
    profile.target='_blank';profile.rel='noopener';
    note.append(hint,craft,profile);
    const revise=()=>{
      const role=person.get(member.value);
      text(hint,role.title);
      text(craft,role.check);
      profile.href=base+'/team/'+role.id;
    };
    const use=button('Use role brief',()=>{work.value=person.get(member.value).purpose;changed();work.focus();});
    use.title='Replace the assignment with this person’s usual brief';
    note.append(use);
    member.onchange=()=>{revise();changed();};
    revise();
    const move=(action,name,fn)=>{
      const control=button(name,()=>{fn();changed();member.focus();});
      control.setAttribute('data-ws-'+action,'');return control;
    };
    const up=move('up','↑',()=>list.insertBefore(row,row.previousElementSibling));
    const down=move('down','↓',()=>list.insertBefore(row.nextElementSibling,row));
    const remove=button('Remove',()=>{
      const next=row.nextElementSibling||row.previousElementSibling;
      row.remove();changed();
      if(next)$('member',next).focus();else add.focus();
    });
    remove.dataset.wsRemove='';
    const bar=element('div',undefined,'ws-tools');
    bar.append(note,up,down,remove);
    const delivery=element('p','','ws-delivery');
    delivery.dataset.wsReturn='';
    body.append(member,work,delivery,bar);
    row.append(counter,body);
    list.append(row);
    return member;
  }
  add.onclick=()=>{
    const used=new Set([lead.value,...values().jobs.map(([id])=>id)]);
    const id=[...current.requested,...pool.map(r=>r.id)].find(id=>!used.has(id)&&!current.omitted.includes(id));
    if(!id||list.children.length>=limit)return;
    const select=assignment(id,person.get(id).purpose);
    changed();select.focus();
  };

  function display(choice,data,focus){
    current={...choice,cacheKey:draftId(choice.key)};
    // A standalone pitch can infer the job and bring extra specialists.
    // A lineup step keeps its fixed job for resubmission.
    if(!step)root.dataset.wsJob=choice.key;
    const source=inventory.get(choice.key);
    const names=ids=>ids.map(id=>person.get(id).name).join(', ');
    text($('label'),source.group+' · Local suggestion');
    text($('title'),source.title);
    const next=choice.shortcut;
    $('footage').hidden=!next;
    if(next){
      text($('latest'),next.title?'Recent cut · '+next.title:'');
      text($('prompt'),next.hint);
      text($('screen'),next.label+' ↗').href=base+next.path;
    }
    const extra=choice.production;
    $('route').hidden=!!parent||!!step||!extra;
    if(!$('route').hidden){
      text($('sequence-label'),extra.before+' → '+source.title+' → '+extra.after);
      text($('lesson'),extra.why);
    }
    text($('why'),[choice.fallback?'Start with two possible directions.':'',
      choice.requested.length?'Recognized in your request · '+names(choice.requested)+'.':'',
      choice.omitted.length?'Left out · '+names(choice.omitted)+'.':'',
      'Change any person or task. Switching people keeps the assignment.'].filter(Boolean).join(' '));
    $('alert').replaceChildren();
    if(choice.reviews.length){
      const review=$('council').firstElementChild.cloneNode(true);
      $('alert').append(review);
    }
    connections.mount(choice,data);
    kept.mount(choice.settings,choice.lockLimit,data.keep);
    lead.value=data.lead;
    $('fixed').checked=!!data.timing;
    $('poses').value=data.timing?.count??4;
    $('rate').value=data.timing?.fps??24;
    $('last').value=data.timing?.last??'';
    $('frames').value=data.timing?.frames??'';
    $('goal').value=data.goal;
    $('test').value=data.test;
    list.replaceChildren();
    for(const [id,ask] of data.jobs)assignment(id,ask);
    $('other').hidden=!!step;
    $('other').replaceChildren(element('h3','Other workflows'),...choice.alternatives.map(key=>
      button(inventory.get(key).title,()=>void choose(key))));
    root.classList.add('ws-composing');
    editor.hidden=false;
    refresh();
    if(focus){
      $('title').focus({preventScroll:true});
      editor.scrollIntoView({block:'start'});
    }
  }
  async function choose(key,copy,focus=true){
    const n=++serial;
    const brief=field.value;
    text(status,'Matching your request to the local roster…');
    try{
      const choice=await request(path+'/suggest',{key,brief});
      if(n!==serial)return;
      if(brief!==field.value){
        text(status,'Your request changed. Choose Find my crew again.');
        return;
      }
      if(current)drafts.set(current.cacheKey,values());
      const source=inventory.get(choice.key);
      const reuse=drafts.get(draftId(choice.key));
      const data=copy??reuse??{...source,...choice};
      display(choice,data,focus);
      text(status,copy?'Editing a private copy. The original workflow stays unchanged.':
        reuse?'Restored your edits for this workflow.':'Check the proposed assignments. Nothing has been sent.');
    }catch(error){if(n===serial)issue(status,error);}
  }
  $('request').onsubmit=event=>{event.preventDefault();void choose(step?root.dataset.wsJob:null);};
  let saving=false;
  $('prepare').onclick=()=>{if(plan.reportValidity())void keep(true);};
  plan.onsubmit=event=>{event.preventDefault();void keep(false);};
  async function keep(linked){
    if(saving||!refresh())return;
    if(linked&&(step||parent||!current.production))return;
    if(linked&&!field.value.trim()){
      text(status,'Write one request for the three steps first.');
      field.focus();
      return;
    }
    saving=true;
    // A response from an earlier search must not change the selected crew.
    serial++;
    const data={request:root.dataset.wsId,plan:values(),...(!linked&&{parent,...attached})};
    const controls=[...root.querySelectorAll('button,textarea,select,input')].filter(item=>!item.disabled);
    for(const el of controls)el.disabled=true;
    lockParts(true);
    const action=$(linked?'prepare':'save'),old=action.textContent;
    text(action,'Saving…');
    try{
      const result=await request(path+(linked?'/production':'/save'),data);
      dirty=false;
      location.assign(path+(linked?'/lineups?room='+result.id+'#linked':'/'+result.id));
    }catch(error){
      saving=false;
      for(const el of controls)el.disabled=false;
      lockParts(false);
      text(action,old);
      issue($('failure'),error);
      $('failure').scrollIntoView({block:'nearest'});
    }
  }
  setupExcerpt(field,changed);
  if(root.dataset.wsCopy){
    const copy=JSON.parse(root.dataset.wsCopy);
    await choose(copy.key,copy,false);
  }else if((location.hash==='#next'&&!step)||withPerson)open();
  else if(field.dataset.wsIdea==='yes')await choose(root.dataset.wsJob||null,undefined,false);
  else if(root.dataset.wsJob)await choose(root.dataset.wsJob,undefined,false);
}

if(location.hash.startsWith('#review-')){
  const review=document.getElementById(location.hash.slice(1));
  if(review?.matches('details.ws-critique')){
    review.open=true;
    review.scrollIntoView({block:'start'});
  }
}
combineReplies({root,path,element,button,filter,clean,request,issue});
lineupEditors(root,path,request,issue);
fieldCheckClient(root,path,request,issue);
newPatternRun(root,path,request,issue);
handoffReviewClient(root,path,request,issue);
producerRoom(root,path,request,issue);
studioCallClient(root,path,request,issue);
reviewLeads(root,path,request,issue);
savedCrews(root,path,request);
writeCopy(root,request);
const meeting=root.querySelector('[data-mt-form]');
if(meeting)invite(meeting,path,request,root.dataset.wsId);
const carry=root.querySelector('[data-mt-carry]');
if(carry)carryMeeting(carry);
correctBrief(root,path,request);
playbackRequests(root,path,request);
tryOnScreen(root);
compareInputs(root,path,request);
if($('protect'))protect($('protect'));
if($('sequence'))connectCrew($('sequence'));
if($('decision')){
  record($('decision'));
  reviewDeliveries(root);
  connectCritique(root,request);
}
if($('tools'))toolSearch($('tools'));
if($('solo'))assignOne($('solo'));
if($('request'))void compose();
const desk=root.querySelector('[data-bd]');
if(desk)crewDeskClient({panel:desk,path,key:root.dataset.wsId,request,element,button,issue});
const panel=root.querySelector('[data-cw]');
if(panel)void connectDesk({panel,path,key:root.dataset.wsId,request,element,button,issue,getCatalog});
const staff=root.querySelector('[data-sc-form]');
if(staff)staffDesk({form:staff,path,key:root.dataset.wsId,request,element,button,issue});
if(root.querySelector('[data-ln-form]'))void setupLineup({getCatalog,root,path,element,button,filter,clean,request,issue});
