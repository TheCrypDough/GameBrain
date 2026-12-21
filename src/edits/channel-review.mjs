import {channelWindow,channelLevels,routeSamples} from './channels.mjs';
import {compileEdit} from './timeline.mjs';
import {audition,readSample} from './listen.mjs';
import {listenSamples} from './listen-samples.mjs';

const label=side=>side==='left'?'Left in both':side==='right'?'Right in both':'As recorded';
const level=n=>n===null?'Silent':n+' dB';
const hint={
  quiet:'Very little sound here. Move to a clear line and try again.',
  left:'Left is much louder. Check for a second voice on the right.',
  right:'Right is much louder. Check for a second voice on the left.',
  both:'Both sides have sound. Listen for different voices or background detail.'
};

function meters(q,samples,range,fps){
  const levels=channelLevels(samples);
  const seconds=n=>(n/fps).toFixed(2);
  q('time').textContent=seconds(range.from)+'–'+seconds(range.to)+' s · Average (RMS) in dBFS';
  for(const side of ['left','right']){
    const {rms}=levels[side];
    q(side+'-bar').style.width=Math.min(100,Math.max(0,100*(60+(rms??-60))/60))+'%';
    q(side+'-level').textContent=level(rms);
  }
  q('peaks').textContent='Peaks · Left '+level(levels.left.peak)+' · Right '+level(levels.right.peak);
  return levels;
}

// The sample is always the recorded input. A pending channel choice alone
// does not change its bytes, so the same excerpt can be compared again.
const signature=p=>JSON.stringify({...p,micChannel:undefined});
export function channelReview(panel,config,hooks){
  const q=k=>panel.querySelector('[data-ear-'+k+']');
  const buttons=['original','left','right'];
  const player=q('ready')&&audition(q,{buttons,stop:hooks.stop});
  const edit=player&&compileEdit(config.plan),saved=edit&&signature(edit.plan);
  let active=false,at,pending,samples,heard,advice;
  const message=text=>{q('status').textContent=text};
  function choice(){
    const side=hooks.side();
    q('current').textContent=label(side);
    q('reset').hidden=!side;
    if(!player)return;
    q('use').disabled=!heard||heard===side;
    q('use').textContent=!heard?'Play a side to choose it':
      heard===side?label(side)+' selected':'Use '+heard+' in both';
  }
  function clear(){
    pending?.abort();pending=null;
    player?.stop();
    at=samples=heard=advice=null;
    message('');
    if(!player)return;
    q('player').hidden=true;
    q('prepare').hidden=q('prepare').disabled=false;
    choice();
  }
  function apply(side){
    player?.stop();
    if(!hooks.apply(side))return;
    message(label(side)+' in the draft. Play the edit to check the mix, then save or undo.');
    (side?q('reset'):panel.querySelector('summary')).focus({preventScroll:true});
  }
  async function prepare(){
    if(!active||pending)return;
    hooks.stop();
    const req=pending=new AbortController();
    at=hooks.position();
    q('prepare').disabled=true;
    message('Loading the original input on this Studio host…');
    try{
      const range=channelWindow(edit,at);
      const data=await readSample(config,'channels',at,req.signal);
      if(pending!==req)return;
      samples=listenSamples(data,range,edit.plan.fps);
      q('prepare').hidden=true;
      q('player').hidden=false;
      advice=meters(q,samples,range,edit.plan.fps);
      message(hint[advice.state]);
      if(document.activeElement===document.body||document.activeElement===q('prepare'))q('original').focus({preventScroll:true});
    }catch(e){
      if(pending===req){
        clear();
        message(e.name==='TypeError'?'Check the connection to Studio and try again.':e.message);
      }
    }finally{
      if(pending===req){pending=null;q('prepare').disabled=false;}
    }
  }
  if(player){
    q('prepare').onclick=prepare;
    for(const key of buttons)q(key).onclick=async()=>{
      if(!active||!samples)return;
      const input=samples,side=key==='original'?'':key;
      heard=null;choice();
      if(await player.play(key,routeSamples(input,side))&&samples===input){
        if(side&&advice[side].peak===null){
          message((side==='right'?'Right':'Left')+' is silent here. Try another line before choosing this side.');
          return;
        }
        heard=side;choice();message(hint[advice.state]);
      }
    };
    q('use').onclick=()=>{if(active&&samples&&heard)apply(heard);};
  }
  q('reset').onclick=()=>apply('');
  panel.ontoggle=()=>{if(!panel.open)clear()};
  window.addEventListener('pagehide',clear);
  return {
    stop:clear,
    moved(frame){if(at!=null&&frame!==at)clear();},
    update(current){
      const valid=!!player&&!!current&&signature(current.plan)===saved;
      if(active!==valid||(!valid&&player)){
        active=valid;clear();
        q('blocked').hidden=active;
        q('ready').hidden=!active;
      }
      choice();
    }
  };
}
