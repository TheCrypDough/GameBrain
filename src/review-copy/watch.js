// Included in the offline player. This page has no Studio origin, network,
// local storage, sign-in or automatic feedback. All choices stay in memory.
const $=id=>document.getElementById(id);
const picture=$('picture');
const config=JSON.parse($('setup').textContent);
let subtitles;
if(config.cues.length&&typeof VTTCue==='function'){
  subtitles=picture.addTextTrack('captions','Captions',config.language);
  for(const cue of config.cues){
    const text=cue.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    subtitles.addCue(new VTTCue(cue.start/1000,cue.end/1000,text));
  }
  subtitles.mode='showing';
  $('cc').hidden=false;
  $('cc').onclick=()=>{subtitles.mode=subtitles.mode==='showing'?'hidden':'showing';updateCC()};
  function updateCC(){
    $('cc').textContent=subtitles.mode==='showing'?'Captions on':'Captions off';
    $('cc').setAttribute('aria-pressed',String(subtitles.mode==='showing'));
  }
  picture.textTracks.addEventListener('change',updateCC);
}
const clock=ms=>{
  const s=Math.floor(ms/1000);
  const pad=v=>String(v).padStart(2,'0');
  return [pad(Math.floor(s/3600)),pad(Math.floor(s/60)%60),pad(s%60)].join(':')+'.'+String(ms%1000).padStart(3,'0');
};
let mark;
function fail(){
  $('status').textContent='Keep the movie and this page together in the extracted folder. Open this page in a browser that can play the movie.';
  $('mark').disabled=true;
}
function ready(){
  $('mark').disabled=false;
  $('status').textContent='Pause where your understanding changed. Mark that moment before writing.';
}
picture.addEventListener('error',fail);
picture.addEventListener('loadedmetadata',ready);
if(picture.error)fail();
else if(picture.readyState>=1)ready();
$('mark').onclick=()=>{
  if(picture.readyState<1||picture.error)return fail();
  picture.pause();
  mark={ms:Math.max(0,Math.min(Math.round(picture.currentTime*1000),config.end-1)),
    muted:picture.muted||picture.volume===0,captions:subtitles?.mode==='showing'};
  $('status').textContent='Marked '+clock(mark.ms)+' · '+(mark.muted?'Muted':'Sound on')+' · '+(config.burned?'Captions in picture':mark.captions?'Captions on':'Captions off');
  $('mark').textContent='Move mark here';
  $('back').hidden=false;
  $('reply').hidden=false;
  $('observation').focus();
  edited();
};
$('back').onclick=()=>{
  picture.pause();
  picture.currentTime=mark.ms/1000;
  picture.focus();
};
function edited(){
  $('return').hidden=true;
  $('copy').value='';
  $('download').removeAttribute('href');
  $('saved').textContent='';
  $('prepare').disabled=!$('observation').value.trim();
}
$('observation').oninput=edited;
function returnFile(data){
  const key=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const text=JSON.stringify({format:'gamebrain-feedback-1',source:config.source,key,...data});
  $('copy').value=text;
  $('download').href='data:application/json;charset=utf-8,'+encodeURIComponent(text);
  $('return').hidden=false;
  $('prepare').disabled=true;
  $('download').focus();
}
$('prepare').onclick=()=>{
  const observation=$('observation').value.trim();
  if(!mark||!observation)return;
  returnFile({observation,...mark});
};
$('download').onclick=()=>{$('saved').textContent='Return the downloaded JSON file to the creator. Nothing was sent automatically.'};
$('select').onclick=()=>{$('copy').focus();$('copy').select()};
