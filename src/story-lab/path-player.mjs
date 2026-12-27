import {begin,tick} from './rehearsal.mjs';
import {player} from './player.mjs';
import {signalRoom} from './room.mjs';
import {createScore} from './sound.mjs';

export function playPaths(root,{scenes,next},stageWalk){
  const find=s=>root.querySelector(s);
  const heading=find('[data-path-title]'),back=find('[data-reconsider]'),memory=find('[data-earlier]');
  const watch=find('[data-watch-story]'),play=find('[data-play-story]'),end=find('[data-path-end]');
  const stages=[...root.querySelectorAll('[data-stage]')];
  const score=createScore(find('[data-sound]'));
  const players=new Map();
  let active=null;
  function run(index,mode,{earlier,hold,decide}={}){
    active?.leave();
    const scene=scenes[index],screen=stages[index];
    stages.forEach(node=>{node.hidden=node!==screen});
    const number=index?'02':'01';
    find('[data-path-number]').textContent='Scene '+number;
    heading.textContent=scene.title;
    watch.setAttribute('aria-pressed',String(mode==='film'));
    play.setAttribute('aria-pressed',String(mode==='play'));
    memory.hidden=!earlier;
    memory.textContent=earlier?earlier.action+' · '+earlier.value:'';
    end.hidden=true;
    back.hidden=!earlier;
    if(!players.has(index)){
      const controller=player(screen,stageWalk,{signalRoom,score,owner:root,onFinish:result=>{
        const {branch,mode,automatic}=result;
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
        end.hidden=false;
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
      if(!mode)screen.querySelector('[data-live-status]').textContent='Watch film follows one route. Play story lets you choose.';
      if(mode)active.start(mode);
    }
  }
  watch.onclick=()=>run(0,'film');
  play.onclick=()=>run(0,'play');
  back.onclick=()=>run(0,'play',{decide:true});
  root.closest('main')?.addEventListener('gamebrain:guide',()=>active?.stop());
  run(0,null);
  root.dataset.ready='';
  watch.disabled=play.disabled=back.disabled=false;
}
