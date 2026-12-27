import {begin,tick} from './rehearsal.mjs';
import {player} from './player.mjs';
import {signalRoom} from './room.mjs';
import {createScore} from './sound.mjs';

export function playPaths(root,{scenes,next},stageWalk,{onScene,onComplete,onCue}={}){
  const find=s=>root.querySelector(s);
  const heading=find('[data-path-title]'),back=find('[data-reconsider]'),memory=find('[data-earlier]');
  const watch=find('[data-watch-story]'),play=find('[data-play-story]'),end=find('[data-path-end]');
  const stages=[...root.querySelectorAll('[data-stage]')];
  const score=createScore(find('[data-sound]'));
  const players=new Map();
  const replay=find('[data-watch-route]');
  // Keep the audience cut in memory only. A fresh play starts a new
  // route. Neither viewing mode rewrites the author's film decisions.
  let active=null,playing=[],finished=null,ownCut=false;
  function run(index,mode,{earlier,hold,decide}={}){
    active?.leave();
    const source=scenes[index],screen=stages[index];
    const scene=ownCut?{...source,film:finished[index]}:source;
    stages.forEach(node=>{node.hidden=node!==screen});
    const number=index?'02':'01';
    find('[data-path-number]').textContent='Scene '+number+(ownCut?' · Your cut':'');
    heading.textContent=scene.title;
    onScene?.(index);
    watch.setAttribute('aria-pressed',String(mode==='film'&&!ownCut));
    play.setAttribute('aria-pressed',String(mode==='play'));
    memory.hidden=!earlier;
    memory.textContent=earlier?earlier.action+' · '+earlier.value:'';
    end.hidden=true;
    replay.hidden=true;
    back.hidden=!earlier;
    if(!players.has(index)){
      const controller=player(screen,stageWalk,{signalRoom,score,owner:root,
        onCue:onCue?cue=>onCue(index,cue):undefined,onFinish:result=>{
        const {branch,mode,automatic}=result;
        if(mode==='play')playing[index]=branch;
        const action=scene[branch],value=scene[branch+'Value'];
        if(index===0&&next[branch]!==null){
          const moveFocus=root.contains(document.activeElement)||document.activeElement===document.body;
          run(next[branch],mode,{earlier:{action,value},hold:!automatic});
          if(moveFocus){
            heading.focus({preventScroll:true});
            root.scrollIntoView({block:'start'});
          }
          return;
        }
        if(mode==='play'){
          finished=playing.slice();
          onComplete?.(finished.filter(Boolean).join('-'));
        }
        end.hidden=false;
        replay.hidden=!finished;
        back.hidden=false;
        find('[data-final-choice]').textContent=action+' · '+value;
        if(screen.contains(document.activeElement)||document.activeElement===document.body)
          back.focus();
      }});
      players.set(index,controller);
    }
    active=players.get(index);
    if(hold||decide){
      const pose=begin(scene,mode);
      active.setup(scene,decide?tick(scene,pose,scene.handoff):pose);
    }else{
      active.setup(scene);
      if(mode)active.start(mode);
    }
  }
  function start(mode){
    ownCut=false;
    if(mode==='play')playing=[];
    run(0,mode);
  }
  watch.onclick=()=>start('film');
  play.onclick=()=>start('play');
  function returnToStart(asFilm){
    if(asFilm&&!finished)return;
    ownCut=asFilm;
    playing=[];
    run(0,asFilm?'film':'play',{decide:!asFilm});
    if(asFilm){
      heading.focus({preventScroll:true});
      root.scrollIntoView({block:'start'});
    }
  }
  replay.onclick=()=>returnToStart(true);
  back.onclick=()=>returnToStart(false);
  root.closest('main')?.addEventListener('gamebrain:guide',()=>active?.stop());
  run(0,null);
  root.dataset.ready='';
  watch.disabled=play.disabled=back.disabled=false;
  return {pause:()=>active?.stop(),start};
}
