// Only the presentation changes here. Each new press still goes through
// the original player and the same clock, including while comparing cues.
const strip=document.getElementById('cue-compare');
const control=document.getElementById('takeover');
const buttons=Array.from(strip.querySelectorAll('button'));
const cue=document.getElementById('crew-cue');
const summary=document.getElementById('cue-summary');
let phase='other', cause, replay=false, mode='both';

function render() {
  const showPicture=mode==='both'||mode==='picture';
  const showPrompt=mode==='both'||mode==='prompt';
  cue.hidden=!showPicture || phase==='other' || phase==='watch' && cue.dataset.shape!=='title';
  cue.dataset.phase=phase;
  cue.textContent=cue.dataset.shape==='title' ? (phase==='watch'?'Watching':'Your move') : '';
  const label=phase==='watch' ? (showPrompt?'Skip':'Skip to play')
    : phase==='control' ? (showPrompt ? (cause==='skip'?strip.dataset.skipped:strip.dataset.automatic) : 'Turn now')
    : '';
  if (label && !replay) control.textContent=label;
  for (const button of buttons) button.setAttribute('aria-pressed',String(button.dataset.view===mode));
  summary.textContent=replay && label ? 'Replay · '+label : showPicture ?
    (showPrompt?'Editor and Controls Designer':'Editor’s picture cue only') :
    (showPrompt?'Controls Designer’s button only':'Original picture and button');
}

for (const button of buttons) button.addEventListener('click',()=>{
  mode=button.dataset.view;
  render();
});
control.addEventListener('handoff',event=>{
  ({phase,cause,replay}=event.detail);
  render();
});
render();
document.addEventListener('DOMContentLoaded',()=>{
  if (document.getElementById('pause').disabled) {
    document.getElementById('prompt').textContent='When can you move?';
    document.getElementById('guide').textContent='Choose Watch & play. Try the picture and button together or one at a time.';
  }
},{once:true});
