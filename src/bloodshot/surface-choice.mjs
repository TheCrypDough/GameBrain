import {NativeIssue,nativePrint} from './native-print.mjs';
import {playtest} from './print-playtest.mjs';
import {printWindow} from './print-window.mjs';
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
  const endings=shotEndings(get,go,()=>scene.fps,changed);
  const timing=printWindow(get,changed);
  const drill=playtest(get,timing,rehearse);
  let trial;
  function changed(){
    stop();
    archive.clear();
    hint.textContent='';
    if(scene)drill.start(scene);
  }
  function stop(){
    reader?.abort();
    reader=null;
    rehearsal?.();
    rehearsal=null;
    trial=null;
    get('trial-note').hidden=get('apply-trial').hidden=true;
    get('revise').textContent='Edit the choice';
    if(finished)URL.revokeObjectURL(finished);
    finished=null;
    get('ready').hidden=true;get('ready').removeAttribute('href');
    get('save').disabled=false;
    build?.abort();build=null;
    lockBuild(false);
    get('game-ready').hidden=true;get('game-ready').removeAttribute('href');
    get('build-status').textContent='';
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
    const hits=timing.read();
    if(!hits){
      hint.textContent='Include a playable frame in your choice.';
      return;
    }
    const sound=scene.sound||Object.values(endings.shots()).some(shot=>shot.info.sound);
    return {...scene,hits,sound,copy:{prompt,action,found,missed},...endings.content(offline)};
  }
  get('choice').onclick=()=>{
    get('result').pause();
    go(edit,get('prompt'));
  };
  get('revise').onclick=()=>{
    const back=trial?get('compare'):get('try');
    go(edit,back);
    back.scrollIntoView({block:'nearest'});
  };
  get('back').onclick=()=>go(review,get('choice'));
  get('try').onclick=()=>rehearse();
  function rehearse(suggestion){
    const data=read();
    if(!data)return;
    go(test,test);
    if(suggestion){
      trial=suggestion;
      get('trial-note').hidden=get('apply-trial').hidden=false;
      get('trial-note').textContent='Timing preview · '+trial.count+' playable frames. Your counts and timing are unchanged.';
      get('revise').textContent='Keep original';
      rehearsal=playPrint(body,{...data,hits:trial.playable},url);
    }else rehearsal=playPrint(body,data,url,null,drill.record);
  }
  get('apply-trial').onclick=()=>{
    const choice=trial;
    if(!choice)return;
    go(edit);
    timing.apply(choice);
    timing.inspect(choice.span[0]);
  };
  get('game-back').onclick=()=>go(edit,get('walk'));
  get('walk').onclick=()=>{
    const data=read();
    if(!data)return;
    go(get('game'));
    rehearsal=rehearseGame(get,data,url);
  };
  const engine=get('engine'),native=get('native');
  function lockBuild(locked){
    get('single').disabled=get('build').disabled=native.disabled=engine.disabled=locked;
    get('cancel-build').hidden=!locked;
  }
  engine.onchange=stop;
  native.onclick=()=>prepare('engine');
  get('cancel-build').onclick=()=>{stop();get('build').focus();};
  get('build').onclick=()=>prepare('zip');
  get('single').onclick=()=>prepare('html');
  async function prepare(mode){
    const data=read();
    if(!data)return;
    stop();
    const task=build=new AbortController(),notice=get('build-status');
    const single=mode==='html',project=mode==='engine';
    const label=project?engine.selectedOptions[0].textContent:'game';
    lockBuild(true);
    const status=text=>{if(build===task)notice.textContent=text;};
    status('Preparing the game on this device…');
    try{
      const output=project?await nativePrint(engine.value,data,file,endings.shots(),task.signal,status):
        await gameArchive(data,file,endings.shots(),task.signal,n=>status('Preparing game · '+n+'%'),single);
      if(build!==task)return;
      const link=get('game-ready');
      finished=link.href=URL.createObjectURL(output);
      link.download=(project?engine.value:'game')+'-print-f'+scene.first+(single?'.html':'.zip');
      link.textContent='Download '+label+(single?' HTML':' ZIP');
      link.hidden=false;
      notice.textContent='Game ready · '+(output.size/1048576).toFixed(2)+' MiB';
      link.focus();
    }catch(error){
      if(error instanceof NativeIssue)status(error.message);
      else if(project)status('Check your Studio connection and FFmpeg, then prepare the game again.');
      else status(single?'Try the game ZIP for large shots or a browser without local hashing.':'The game could not be prepared. Try a shorter shot.');
    }finally{
      if(build===task){
        build=null;
        lockBuild(false);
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
  for(const input of inputs)input.oninput=changed;
  return {
    draft(){
      return {words:Object.fromEntries(keys.map(k=>[k,get(k).value])),shots:endings.shots(),span:timing.draft()};
    },
    restore(shots,span){endings.restore(shots);timing.restore(span);},
    start(shot,source,href){
      scene=shot;file=source;url=href;
      timing.start(shot,href);
      drill.start(shot);
      archive.place(get('after'),file);
      get('choice').hidden=!shot.hits.some(Boolean);
    },
    reset(clear){
      endings.stop(clear);
      drill.reset();
      timing.reset(clear);
      go(review);
      get('choice').hidden=true;
      scene=file=url=null;
    }
  };
}
