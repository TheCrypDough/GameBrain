import {lendCanvas,playPicture} from '../figure/inside-player.mjs';
import {firstPlay} from '../figure/inside-rules.mjs';

// The monitor owns the renderer. Give it back to the exact frame even
// after Escape. A changed piece or a lost WebGL context ends this trial.
export function tryStage({plan,figures,canvas,paint},signal,restore){
  const dialog=document.querySelector('[data-step-inside]').content.querySelector('dialog').cloneNode(true);
  const settings=firstPlay(plan);
  const release=lendCanvas(dialog,canvas);
  let player,closed=false;
  function finish(){
    if(closed)return;
    closed=true;
    signal.removeEventListener('abort',finish);
    window.removeEventListener('pagehide',finish);
    const result=player?.observation();
    player?.close();
    if(dialog.open)dialog.close();
    dialog.remove();
    release();
    if(!signal.aborted)restore(result?.finished?settings[result.chosen]?.label:null);
  }
  try{
    signal.addEventListener('abort',finish,{once:true});
    window.addEventListener('pagehide',finish,{once:true});
    dialog.addEventListener('close',finish,{once:true});
    dialog.querySelector('[data-exit-shot]').onclick=finish;
    document.body.append(dialog);
    dialog.showModal();
    const renderer=Object.assign((...args)=>paint(...args),{close(){}});
    player=playPicture(dialog,{plan,figures,settings},renderer);
  }catch(error){finish();throw error;}
}
