import {shotEndings} from './surface-endings.mjs';
import {playPrint} from './surface-player.mjs';
import {portableScene} from './detail-export.mjs';
import {gameArchive,rehearseGame} from './print-game.mjs';

export function printChoice(get,archive){
  const review=get('review'),edit=get('writing'),test=get('test');
  const body=get('playable'),hint=get('hint'),dialog=get('film');
  const keys=['prompt','action','found','missed'];
  const inputs=keys.map(get);
  let scene,reader,rehearsal,file,url,finished,build;
  const endings=shotEndings(get,go,()=>scene.fps,()=>{stop();archive.clear();});
  function stop(){
    reader?.abort();
    reader=null;
    rehearsal?.();
    rehearsal=null;
    if(finished)URL.revokeObjectURL(finished);
    finished=null;
    get('ready').hidden=true;get('ready').removeAttribute('href');
    get('save').disabled=false;
    build?.abort();build=null;
    get('single').disabled=false;
    get('game-ready').hidden=true;get('game-ready').removeAttribute('href');
    get('build-status').textContent='';
    get('build').disabled=false;
    get('cancel-build').hidden=true;
  }
  function go(view,focus){
    stop();
    for(const panel of [review,edit,test,get('picker'),get('game')])panel.hidden=panel!==view;
    if(file)archive.place(get(view===review?'after':'choice-save'),file);
    dialog.scrollTop=0;
    hint.textContent='';
    focus?.focus({preventScroll:true});
  }
  function read(offline=false){
    for(const field of inputs){
      if(!field.value.trim()){
        hint.textContent='Give the player a question, an action and two outcomes.';
        field.focus();return;
      }
    }
    const [prompt,action,found,missed]=inputs.map(field=>field.value.trim());
    if(found===missed){
      hint.textContent='Give each decision a different outcome.';
      get('missed').focus();return;
    }
    const sound=scene.sound||Object.values(endings.shots()).some(shot=>shot.info.sound);
    return {...scene,sound,copy:{prompt,action,found,missed},...endings.content(offline)};
  }
  get('choice').onclick=()=>{
    get('result').pause();
    go(edit,get('prompt'));
  };
  get('revise').onclick=()=>go(edit,get('try'));
  get('back').onclick=()=>go(review,get('choice'));
  get('try').onclick=()=>{
    const data=read();
    if(!data)return;
    go(test,test);
    rehearsal=playPrint(body,data,url);
  };
  get('game-back').onclick=()=>go(edit,get('walk'));
  get('walk').onclick=()=>{
    const data=read();
    if(!data)return;
    go(get('game'));
    rehearsal=rehearseGame(get,data,url);
  };
  get('cancel-build').onclick=()=>{stop();get('build').focus();};
  get('build').onclick=()=>prepare(false);
  get('single').onclick=()=>prepare(true);
  async function prepare(single){
    const data=read();
    if(!data)return;
    stop();
    const task=build=new AbortController(),notice=get('build-status');
    get('single').disabled=get('build').disabled=true;
    get('cancel-build').hidden=false;
    notice.textContent='Preparing the game on this device…';
    try{
      const output=await gameArchive(data,file,endings.shots(),task.signal,n=>{
        if(build===task)notice.textContent='Preparing game · '+n+'%';
      },single);
      if(build!==task)return;
      const link=get('game-ready');
      finished=link.href=URL.createObjectURL(output);
      link.download='game-print-f'+scene.first+(single?'.html':'.zip');
      link.textContent=single?'Download game HTML':'Download game ZIP';
      link.hidden=false;
      notice.textContent='Game ready · '+(output.size/1048576).toFixed(2)+' MiB';
      link.focus();
    }catch{
      if(build===task)notice.textContent=single?'Try the game ZIP for large shots or a browser without local hashing.':'The game could not be prepared. Try a shorter shot.';
    }finally{
      if(build===task){
        build=null;
        get('single').disabled=false;
        get('build').disabled=false;
        get('cancel-build').hidden=true;
      }
    }
  }
  get('save').onclick=()=>{
    const data=read(true);
    if(!data)return;
    stop();
    hint.textContent='Preparing the offline movie on this device…';
    const job=reader=new FileReader();
    get('save').disabled=true;
    function failed(){
      if(reader!==job)return;
      stop();
      hint.textContent='The interactive file could not be prepared. Try a shorter selection.';
    }
    job.onerror=failed;
    job.onload=()=>{
      if(reader!==job)return;
      try{
        const movie=job.result.slice(job.result.indexOf(',')+1);
        const page=portableScene(data,movie,body.dataset);
        const save=get('ready');
        finished=save.href=URL.createObjectURL(page);
        save.download='play-print-f'+scene.first+'.html';
        save.hidden=false;
        hint.textContent='Ready to play in a browser, even offline.';
        reader=null;
        save.focus();
      }catch{failed();}
    };
    try{job.readAsDataURL(file);}catch{failed();}
  };
  for(const input of inputs)input.oninput=()=>{stop();hint.textContent='';};
  return {
    draft(){
      return {words:Object.fromEntries(keys.map(k=>[k,get(k).value])),shots:endings.shots()};
    },
    restore:endings.restore,
    start(shot,source,href){
      scene=shot;file=source;url=href;
      archive.place(get('after'),file);
      get('choice').hidden=!shot.hits.some(Boolean);
    },
    reset(clear){
      endings.stop(clear);
      go(review);
      get('choice').hidden=true;
      scene=file=url=null;
    }
  };
}
