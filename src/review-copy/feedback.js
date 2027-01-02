// Included in the offline player. This page has no Studio origin, network,
// local storage, sign-in or automatic feedback. All choices stay in memory.
const $=id=>document.getElementById(id);
const config=JSON.parse($('setup').textContent);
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
$('download').onclick=()=>{$('saved').textContent='Return the downloaded JSON file to the creator. Nothing was sent automatically.'};
$('select').onclick=()=>{$('copy').focus();$('copy').select()};
