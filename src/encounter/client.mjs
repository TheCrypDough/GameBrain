import {comparisons} from '../figure/study-client.mjs';
import {encounterPicture} from './paint.mjs';
import {advance,begin,fresh,span,labels} from './rules.mjs';
import {play} from './play.mjs';
import {signals} from '../figure/signals.mjs';
import {directTeam} from '../figure/crew-client.mjs';
import {readEncounter,options} from './rules.mjs';

const root=document.querySelector('[data-encounter]'),path=root.dataset.studio;
const setup=JSON.parse(root.dataset.encounter),data=structuredClone(setup.data);
const get=key=>root.querySelector('[data-ec-'+key+']');
const player=()=>setup.cast?.find(entry=>entry.id===get('actor')?.value)?.data??setup.player;
import {capture} from './capture.mjs';
import {playSettings} from '../workspace/guide-settings.mjs';
const hooks={},game=play(root,data,player,hooks);
const choices={...options,signal:['Guard cue',Object.keys(signals)]};
playSettings(root,data,choices,[
  ['Tell','creature glow pose'],['60 fps (+30 warning frames in round 1)','warning impact guard recovery'],
  ['Challenge','pattern goal signal']
],()=>game.readout(),'combat');

// This silent, separate first round never issues an input, opens a mic,
// records a playtest or changes the position of the real player.
function previewWarning(){
  const panel=root.querySelector('[data-ac-study]');
  const sample=panel.querySelector('[data-ac-sample]');
  const slider=panel.querySelector('[data-ac-scrub]');
  const position=panel.querySelector('[data-ac-position]');
  const stops=[...panel.querySelectorAll('[data-ac-stops] button')];
  let mark=0,render;
  function repaint(){
    if(!panel.open)return;
    const state=fresh();
    begin(state,data);
    const total=span(state,data);
    slider.max=total+data.impact+data.recovery-1;
    const points=[0,total-data.guard,total,total+data.impact];
    if(mark!==null)slider.value=points[mark];
    const frame=slider.valueAsNumber;
    for(let i=0;i<frame;i++)advance(state,data);
    render??=encounterPicture(sample);
    render(state,data,null,false,'rival');
    position.textContent=labels[state.phase]+' · tick '+frame+' of 0–'+slider.max;
    stops.forEach((node,i)=>node.setAttribute('aria-pressed',points[i]===frame));
    return state;
  }
  stops.forEach((button,i)=>button.onclick=()=>{mark=i;repaint();});
  slider.oninput=()=>{mark=null;repaint();};
  panel.addEventListener('toggle',repaint);
  comparisons(root,(g,w,h)=>{
    const state=repaint();
    g.drawImage(sample,0,0,w,h);
    return [data.creature,data.pose,labels[state.phase],'tick '+state.total,'60 fps'].join(' · ');
  });
  repaint();
  return repaint;
}

function editor(){
  let busy=false,dirty=false,pending;
  const {previous,workflow,credits,offers,actor}=setup;
  const rehearse=previewWarning();
  const status=get('status'),error=get('error');
  const fields=[...root.querySelectorAll('[data-ec-setting]')];
  const describe=(key,value)=>key==='signal'?(signals[value]?.[0]??'No extra signal'):String(value);
  const team=directTeam({root,data,saved:credits,offers,describe,refresh(){
    for(const el of fields)el.value=data[el.dataset.ecSetting];
    get('signal').value=data.signal??'';
    changes();game.reset();
  }});
  // Listen before accepting a field. An audition must not spend a guard,
  // adopt a suggestion, reset the playtest or grant a credit.
  const suggestions=new Map(offers.filter(s=>s.control==='signal').map(s=>[s.token,s]));
  for(const button of root.querySelectorAll('article [data-ac-try]')){
    const cue=suggestions.get(button.dataset.acTry);
    if(!cue)continue;
    const hear=document.createElement('button');
    hear.type='button';hear.textContent='Hear '+cue.text;
    hear.onclick=()=>game.audition(cue.value);
    button.after(hear);
  }
  const idle=status.textContent;
  const deliver=get('delivery');
  const enableRecording=previous?capture({root,get,game,hooks,request,url:path+'/'+previous+'/runs'}):null;
  function changes(){
    rehearse();
    dirty=JSON.stringify(data)!==JSON.stringify(setup.data)||team.dirty()||(get('actor').value||null)!==actor;
    enableRecording?.(!dirty);
    if(deliver){
      get('download').hidden=dirty;
      if(get('prepare'))get('prepare').hidden=dirty;
      get('review').hidden=dirty||!get('review').dataset.ready;
      deliver.textContent=dirty?'Save your changes before exporting or building.':'';
    }
    status.textContent=dirty?'Unsaved changes':idle;
    error.textContent='';
  }
  get('signal').onchange=()=>{
    const key=get('signal').value;
    if(key)data.signal=key;
    else delete data.signal;
    team.changed();changes();game.reset();
  };
  for(const input of fields)input.oninput=()=>{
    const key=input.dataset.ecSetting;
    data[key]=typeof options[key][1][0]==='number'?Number(input.value):input.value;
    team.changed();changes();game.reset();
  };
  for(const key of ['alternate','revert']){
    const button=get(key);
    if(!button)continue;
    button.onclick=()=>{
      const control=get('setting="guard"');
      control.value=button.getAttribute('data-ec-'+key);
      control.dispatchEvent(new Event('input'));
      get('start').focus();
    };
  }
  get('actor').oninput=()=>{changes();game.reset();};
  get('title').oninput=()=>{data.title=get('title').value;team.changed();changes();};
  async function request(url,body){
    const response=await fetch(url,{headers:{accept:'application/json'},...(body&&{method:'POST',
      body:new URLSearchParams({data:JSON.stringify(body)})})});
    if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again and retry.');
    const result=await response.json();
    if(!response.ok)throw new Error(result.error??'Reopen the encounter and retry.');
    return result;
  }
  if(deliver&&!get('review').hidden)get('review').dataset.ready='true';
  if(get('build'))get('build').onsubmit=async event=>{
    event.preventDefault();
    if(busy||dirty||!previous)return;
    game.stop();busy=true;root.inert=true;
    deliver.textContent='Building a private game…';
    try{
      const {id}=await request(path+'/'+previous+'/build',{label:get('label').value});
      get('canvas').href=root.dataset.project+'/canvas?revision='+id;
      get('release').href=root.dataset.project+'#revision-'+id;
      get('review').dataset.ready='true';
      get('review').hidden=false;
      get('prepare').remove();
      deliver.textContent='Ready for review.';
    }catch(err){deliver.textContent=err.message;}
    finally{
      busy=false;root.inert=false;
      if(!get('review').hidden)get('canvas').focus();
    }
  };
  async function save(fork){
    if(busy)return;
    try{
      const draft={data:readEncounter(data),previous:fork?null:previous,copied:fork?previous:null,workflow,
        actor:get('actor').value||null,sources:team.selected()};
      const key=JSON.stringify(draft);
      if(pending?.key!==key)pending={key,id:crypto.randomUUID()};
      game.stop();busy=true;root.inert=true;error.textContent='';status.textContent='Saving…';
      const result=await request(path,{...draft,id:pending.id});
      dirty=false;
      location.assign(path+'/'+result.id);
    }catch(e){
      busy=false;root.inert=false;changes();
      error.textContent=e.message;error.scrollIntoView({block:'nearest'});
    }
  }
  if(get('save'))get('save').onclick=()=>save(false);
  if(get('fork'))get('fork').onclick=()=>save(true);
  get('open').onclick=()=>{document.getElementById('encounters').open=true;};
  const more=get('more');
  if(more)more.onclick=async()=>{
    more.disabled=true;
    try{
      const page=await request(path+'/history/'+more.dataset.ecMore);
      for(const item of page.rows){
        const a=document.createElement('a'),li=document.createElement('li');
        a.href=path+'/'+item.id;a.textContent=item.title+' · v'+item.version;
        li.append(a);get('history').append(li);
      }
      if(page.before)more.dataset.ecMore=page.before;
      else more.hidden=true;
    }catch(e){error.textContent=e.message;}
    finally{more.disabled=false;}
  };
  window.addEventListener('beforeunload',event=>{
    if(dirty){event.preventDefault();event.returnValue=true;}
  });
  window.addEventListener('pageshow',event=>{if(event.persisted&&busy)location.reload();});
}
if(!setup.portable)editor();
root.inert=false;
