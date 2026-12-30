// The export writes only an audience-facing menu above this line.
const byId=id=>document.getElementById(id);
const play=byId('play'),resume=byId('resume');
const poster=play.querySelector('video');
const entries=films.map(({event},i)=>{
  const item=document.createElement('li');
  const number=document.createElement('span');
  number.textContent=String(i+1).padStart(2,'0');
  const name=document.createElement('b');
  name.textContent=event;
  const button=document.createElement('button');
  const detail=document.createElement('span');
  button.type='button';
  button.append(number,name,detail);
  button.addEventListener('click',()=>choose(i));
  item.append(button);
  document.querySelector('ol').append(item);
  return {button,detail,passed:new Set()};
});
let current,waiting;
function showTests(){
  const {passed,detail}=entries[current];
  for(const [key,label,result] of [['watch','Watch','ended'],['skip','Skip','skipped']]){
    const ok=passed.has(result);
    byId(key).textContent=label+(ok?' · Input received':' · Waiting');
    byId(key).classList.toggle('ok',ok);
  }
  detail.textContent=passed.size+' / 2';
  detail.setAttribute('aria-label',passed.size+' of 2 returns checked');
  detail.classList.toggle('ok',passed.size===2);
}
function choose(i){
  if(window.GameBrainCinematics.active)return;
  current=i;
  waiting=null;
  resume.hidden=true;
  const {event,file,language,returnCue}=films[i];
  byId('number').textContent='Scene '+String(i+1).padStart(2,'0');
  byId('format').textContent=file.split('.').pop().toUpperCase()+(language?'  ·  CC '+language:'');
  byId('name').textContent=event;
  byId('cue').textContent=returnCue||'No return cue';
  byId('result').textContent='Watch to the end, then play again and choose Skip.';
  entries.forEach(({button},j)=>button.setAttribute('aria-current',i===j?'true':'false'));
  document.querySelector('code').textContent='await window.GameBrainCinematics.play("'+event+'");';
  poster.src='GameBrainFilm/'+file;
  play.disabled=false;
  showTests();
}
poster.addEventListener('loadedmetadata',()=>{
  if(poster.duration>0)poster.currentTime=Math.min(poster.duration*.25,1);
});
poster.addEventListener('error',()=>{
  byId('result').textContent='The browser could not open this file. Check the clip and its codec.';
});
play.addEventListener('click',async()=>{
  waiting=null;
  resume.hidden=true;
  const result=await window.GameBrainCinematics.play(films[current].event);
  if(result!=='ended'&&result!=='skipped'){
    byId('result').textContent='Playback could not finish. Check the file or try a compatible browser.';
    return;
  }
  waiting=result;
  byId('result').textContent=(result==='ended'?'Reached the end.':'Skipped.')+' Confirm you can act again.';
  resume.hidden=false;
  resume.focus();
});
resume.addEventListener('click',()=>{
  if(!waiting)return;
  const {passed}=entries[current];
  passed.add(waiting);
  waiting=null;
  showTests();
  byId('result').textContent=passed.size===2?'Both returns accepted input in this player.':
    passed.has('ended')?'Input received. Replay and choose Skip.':'Input received. Replay and watch to the end.';
  resume.hidden=true;
  play.focus();
});
byId('total').textContent=String(films.length).padStart(2,'0');
entries.forEach(({detail})=>{detail.textContent='0 / 2';});
choose(0);
