import {lendCanvas,playPicture} from '../figure/inside-player.mjs';
import {firstPlay} from '../figure/inside-rules.mjs';

// Keep only completed paths on this setup, with a distinct record of
// watching, skipping or retrying. Use the labels the player actually saw.
export function showRuns(panel,runs,again){
  panel.hidden=!runs.length;
  if(panel.hidden)return;
  const seen=new Set(runs.map(x=>x.side));
  const watched=runs.some(x=>x.entry==='Watched');
  const skipped=runs.some(x=>x.entry==='Took control early');
  const lines=[...seen].map(side=>{
    const paths=runs.filter(x=>x.side===side);
    const {action,outcome}=paths[0];
    return paths.map(row=>row.entry).join(' / ')+' · '+action+' → '+outcome;
  });
  const step=seen.size===1?'Try the other ending. What changes?':!watched?'Watch the opening. When do you see the clue?':
    !skipped?'Try taking control early. Can you still find the clue?':'Which clue could carry both paths even after skipping?';
  const summary=panel.querySelector('summary');
  summary.textContent=seen.size+' of 2 endings · Compare paths';
  panel.querySelector('[data-ip-next]').textContent=step;
  const ask=seen.size===1?'Suggest a clear contrast for the other path.':'Keep both paths distinct. What should I notice if I skip the opening?';
  panel.querySelector('[data-ip-for-note]').textContent=['Rehearsal only.',...lines,ask].join('\n');
  panel.querySelector('[data-ip-clear]').onclick=()=>{
    runs.length=0;
    panel.open=false;
    panel.hidden=true;
    panel.querySelector('[data-ip-for-note]').textContent='';
    again();
  };
}

// The monitor owns the renderer. Give it back to the exact frame even
// after Escape. A changed piece or a lost WebGL context ends this trial.
export function tryStage({plan,figures,canvas,paint},signal,runs,restore){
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
    player=playPicture(dialog,{plan,figures,settings},renderer,undefined,{decided(side){
      if(!side)return;
      const {entry}=player.observation();
      if(!runs.some(run=>run.side===side&&run.entry===entry))
        runs.push({side,entry,action:settings[side].label,outcome:settings[side].reply});
    }});
  }catch(error){finish();throw error;}
}
