import {readingFrames,seconds} from './first-look.mjs';
import {openingPlayer} from './first-player.mjs';
import {downloadOpening,importOpening} from './first-file.mjs';

export function fileControls(panel,blank,update){
  const get=k=>panel.querySelector('[data-look-'+k+']');
  const first=get('first'),last=get('last'),delay=get('delay'),art=get('art');
  const copy=get('keep'),file=get('file'),notice=get('save');
  const choose=get('choose'),pick=get('import');
  let initial,pending=false,valid=false,serial=0;
  const player=openingPlayer(panel,n=>{delay.value=n;refresh()});
  const data=()=>({opening:first.value,clue:last.value,frames:delay.valueAsNumber,look:art.value});
  function controls(){
    if(copy)copy.disabled=pending||!valid;
    file.disabled=pending||!valid;
    pick.disabled=pending;
  }
  function refresh(){
    const draft=data(),frames=draft.frames;
    get('time').textContent=seconds(frames)+' · '+frames+'f';
    delay.setAttribute('aria-valuetext',seconds(frames)+' or '+frames+' frames');
    const plan=player.reset(draft);
    valid=Boolean(plan);
    update?.(draft,valid);
    controls();
    if(!pending)notice.textContent='';
    get('hint').textContent=!plan?'You can rewrite either line here.':plan.cut<readingFrames(plan.opening)?
      'A quick cut. Can you finish the line before the reveal?':'Play to choose the moment yourself and test it in the film.';
  }
  for(const field of [first,last,delay,art])field.addEventListener('input',refresh);
  const stamp=()=>JSON.stringify(data());
  function replace({opening,clue,frames,look}){
    first.value=opening;
    last.value=clue;
    delay.value=frames;
    art.value=look;
    initial=stamp();
    refresh();
  }
  function stop(){
    ++serial;
    player.stop();
    pending=false;
    controls();
  }
  async function transfer(source){
    if(pending||(!source&&!valid))return;
    const draft=data(),at=stamp(),ticket=++serial;
    pending=true;
    controls();
    notice.textContent=source?'Reading the opening…':'Preparing the offline player…';
    try{
      const result=source?await importOpening(source):await blank();
      if(ticket!==serial||panel.matches('dialog:not([open])'))return;
      if(stamp()!==at){notice.textContent='Your lines or timing changed. Try again when ready.';return}
      if(source){
        if((draft.opening||draft.clue)&&!confirm('Replace this preview with the two lines, timing and backdrop from the file?')){
          notice.textContent='Your preview is unchanged.';
          return;
        }
        replace(result);
        get('intro').textContent='From your offline copy. Review both lines before you use them.';
        notice.textContent='Opened the two lines, cut timing and backdrop.';
        panel.querySelector('[data-version=read]').focus();
      }else{
        downloadOpening(result,draft);
        initial=at;
        notice.textContent='Copy prepared. Check your downloads.';
      }
    }catch{
      if(ticket!==serial)return;
      notice.textContent=source?'Choose a GameBrain opening HTML file. Your preview is unchanged.':
        panel.matches('dialog')?'Could not prepare a copy. Check your connection to Studio and try again. Your lines are still here.':
        'The file could not be prepared. Keep this tab open and try saving again.';
    }finally{
      if(ticket===serial){pending=false;controls()}
    }
  }
  file.onclick=()=>transfer();
  pick.onclick=()=>{choose.value='';choose.click()};
  choose.onchange=()=>{
    const source=choose.files?.[0];
    choose.value='';
    if(source)transfer(source);
  };
  // Only the copied values have made it to the desk. A chosen backdrop
  // or an uncopied timing change still belongs to the local preview.
  function copied(includeCut){
    const {opening,clue,frames}=data();
    initial=JSON.stringify({...JSON.parse(initial),opening,clue,...(includeCut&&{frames})});
  }
  return {data,replace,refresh,copied,dirty:()=>initial!==undefined&&stamp()!==initial,stop};
}
