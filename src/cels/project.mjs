import {attachNotes} from '../workspace/drawing-notes-client.mjs';
import {requestId} from '../studio-request.mjs';
import {compareTakes} from './compare.mjs';
import {acting} from './acting.mjs';
import {renderer} from './paint.mjs';
import {places} from './places.mjs';
import {study,actions,palettes,retime,surface,backdrop} from './study.mjs';
import {filmPanel} from './movie.mjs';
import {targetLine,matched,fitHolds} from './target.mjs';
import {layout,deliver,readFile} from './export.mjs';
import {readClip,addTiming,timingPlan,exposures} from './model.mjs';

async function call(url,body){
  const response=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{accept:'application/json'},
    ...(body?{method:'POST',body:new URLSearchParams({data:JSON.stringify(body)})}:{})});
  if(response.redirected||response.status===401)throw new Error('Sign in again. Download the editable file first to protect your drawings.');
  if(!response.ok)throw new Error(response.status===409?
    'A different version was saved. Choose Save a copy in Actions and versions.':
    'Could not open or save the action. Keep an editable file while you check the connection.');
  return response.json();
}

export function projectPanel({root,get,info,state,apply,importClip,notice,stop,seek,drawing}){
  const base=root.dataset.root,url=base+'/cels';
  let selected=info.saved,historyPage=info.history,busy=false,reading=0;
  let last=selected?.clip??state().clip,request=null;
  const dirty=()=>last!==state().clip;
  const cinema=filmPanel({root,get,info,state,selection:()=>selected,dirty,stop});
  const review=attachNotes({root,info,base,desk:url,take:()=>selected,stop,seek,
    playhead:()=>state().time,dirty:()=>dirty()||pending()||drawing()});
  function pending(){
    return ['name','note','fps','hold'].some(k=>get(k).value!==get(k).defaultValue);
  }
  window.addEventListener('beforeunload',event=>{
    if(dirty()||busy||pending()||drawing()){event.preventDefault();event.returnValue=true;}
  });
  function update(){
    const {clip}=state();
    get('version').textContent=(selected?'v'+selected.version:'New')+(dirty()?' · Edited':'');
    const latest=selected?.latest===selected?.id;
    get('save').textContent=!latest?'Save a copy':selected?'Save version':'Save action';
    const game=get('game');
    game.hidden=!selected||dirty();
    if(!game.hidden)game.href=base+'/levels?drawing='+selected.id;
    get('planes').hidden=game.hidden;
    if(!game.hidden)get('planes').href=base+'/multiplane?cel='+selected.id;
    previewPlace();
    cinema.update();
    review.update();
    const atlas=layout(clip,Number(get('resolution').value));
    get('format').textContent=`${atlas.frameWidth} × ${atlas.frameHeight} each · ${atlas.width} × ${atlas.height} sheet`;
  }
  function historyList(reset=true){
    if(reset)get('history').replaceChildren();
    if(!historyPage.rows.length&&reset)get('history').textContent='Your first save will appear here.';
    for(const item of historyPage.rows){
      const row=document.createElement('a');
      row.href=url+'/'+item.id+review.suffix;
      row.textContent=`${item.name} · v${item.version} · ${item.frames}f / ${item.fps} fps`;
      if(item.id===selected?.id)row.setAttribute('aria-current','page');
      get('history').append(row);
    }
    get('older').hidden=!historyPage.before;
  }
  historyList();
  get('older').onclick=async function(){
    if(busy||this.disabled)return;
    this.disabled=true;
    const target=historyPage;
    try{
      const page=await call(url+'/history/'+target.before);
      if(target===historyPage){historyPage=page;historyList(false);}
    }catch(err){notice(err.message);}
    finally{this.disabled=false;}
  };
  async function save(fork){
    if(busy||drawing())return;
    reading++;
    stop();
    const {clip}=state();
    const previous=fork||!selected||selected.latest!==selected.id?null:selected.id;
    try{
      readClip(clip);
      busy=true;root.inert=true;
      notice('Saving this action…');
      const production=root.querySelector('[data-keep-piece]:checked')?.value;
      if(request?.clip!==clip||request?.previous!==previous||request?.production!==production){
        request={id:requestId(),production,workflow:info.crew?.id??null,previous,clip};
      }
      const head=await call(url,request);
      selected=head;last=clip;request=null;
      history.replaceState(null,'',url+'/'+head.id+review.suffix);
      const rows=Array.from(get('history').children);
      get('history').replaceChildren();
      const cached=historyPage;
      historyPage={rows:[head],before:cached.before};
      historyList();
      for(const a of rows){
        a.removeAttribute('aria-current');
        if(a.href!==location.href)get('history').append(a);
      }
      update();
      notice('Saved version '+head.version+'. Earlier drawings stay in Actions and versions.');
    }catch(err){notice(err.message);}
    finally{busy=false;root.inert=false;}
  }
  get('save').onclick=()=>save(false);
  get('fork').onclick=()=>save(true);
  get('new').onclick=()=>location.assign(url+(info.crew?'?from='+info.crew.id+(review.suffix?'&'+review.suffix.slice(1):''):review.suffix));
  get('resolution').onchange=update;
  for(const btn of root.querySelectorAll('[data-file]'))btn.onclick=async()=>{
    stop();
    try{
      const {clip,index}=state();
      await deliver(clip,index,btn.dataset.file,Number(get('resolution').value));
      notice('Download prepared from the current drawings.');
    }catch(err){notice(err.message);}
  };
  get('file').onchange=async function(){
    const file=this.files[0],token=++reading;
    if(!file||busy||drawing())return;
    const prior=state().clip;
    this.value='';
    stop();
    try{
      const clip=await readFile(file);
      if(token!==reading||busy)return;
      if(drawing())return notice('Finish drawing and choose the file again.');
      if((dirty()||pending()||prior!==state().clip)&&!confirm('Replace unsaved changes with the imported action?'))return;
      selected=null;last=null;request=null;
      history.replaceState(null,'',url+(info.crew?'?from='+info.crew.id+(review.suffix?'&'+review.suffix.slice(1):''):review.suffix));
      get('history').querySelector('[aria-current]')?.removeAttribute('aria-current');
      importClip(clip);
      notice('Opened on this device. Save to keep a new action in the project.');
    }catch(err){if(token===reading)notice(err.message);}
  };
  const rateHistory=new Map();
  const takeNumber=()=>get('take')?.value??'';
  function paceStatus(frames){
    get('span').value=frames||'';
    get('pace-result').textContent='';
    const prior=rateHistory.get(takeNumber())?.at(-1);
    get('restore-rate').disabled=!prior||prior.after!==get('plan').value;
  }
  function fillSheet(text){
    get('plan').value=text;
    get('plan').dispatchEvent(new Event('input'));
  }
  function fit(ratio){
    const note=get('pace-result');
    const before=get('plan').value;
    try{
      const {fps,poses}=timingPlan(before);
      const {frames}=exposures({poses});
      const max=Math.min(1440,poses.length*240);
      const target=ratio?Math.min(max,Math.max(poses.length,(ratio<1?Math.floor:Math.ceil)(frames*ratio))):get('span').valueAsNumber;
      if(!Number.isInteger(target)||target<poses.length||target>max)
        throw new Error('Choose a whole number from '+poses.length+' to '+max+'.');
      if(target===frames)throw new Error('Already at '+frames+' frames. Try another total or change the frame rate.');
      const holds=fitHolds({frames:target},poses.map(p=>p.hold));
      const after=[fps+' fps',...poses.map((row,i)=>holds[i]+': '+row.note)].join(' | ');
      if(after.length>get('plan').maxLength)throw new Error('Shorten the pose labels to leave room for the new timing.');
      timingPlan(after);
      const old=rateHistory.get(takeNumber())??[];
      rateHistory.set(takeNumber(),[...old.slice(-11),{before,after}]);
      fillSheet(after);
      note.textContent=frames+' → '+target+' frames. Compare the rhythm before adding drawings.';
    }catch(error){note.textContent=error.message;}
  }
  get('quick').onclick=()=>fit(.8);
  get('long').onclick=()=>fit(1.2);
  get('fit').onclick=()=>fit(0);
  get('restore-rate').onclick=()=>{
    const changes=rateHistory.get(takeNumber());
    if(changes?.at(-1)?.after===get('plan').value)fillSheet(changes.pop().before);
  };
  function inspect(){
    paceStatus(0);
    const text=get('plan').value;
    const t=info.crew?.timing;
    if(!text.trim()){get('timing').textContent=targetLine(t);return;}
    try{
      const plan=timingPlan(text);
      const {frames,poses}=exposures(plan);
      paceStatus(frames);
      get('timing').textContent=`${poses.length} drawings · ${frames} frames · ${plan.fps} fps · ${(frames/plan.fps).toFixed(2)} s. `+
        (plan.ranges?'Read as consecutive ranges from frame 1. ':'Read as hold lengths. ')+
        (t?(matched(t,plan)?'Matches the drawing plan.':'Different from your plan. '+targetLine(t)):'Check this count against the brief. Only these timings set the poses.');
    }catch(err){get('timing').textContent=err.message;}
  }
  get('plan').oninput=inspect;
  inspect();
  const proposals=info.crew?.suggestions??[];
  if(proposals.length){
    const edits=proposals.map(row=>row.timing);
    const read=id=>id===Number(get('take').value)?get('plan').value:edits[id];
    get('plan').oninput=()=>{
      edits[Number(get('take').value)]=get('plan').value;
      inspect();
    };
    const choose=id=>{
      get('take').value=String(id);
      const chosen=proposals[id];
      get('keys').textContent=chosen.keys;
      get('cleanup').textContent=chosen.cleanup;
      get('plan').value=edits[id];inspect();
      get('mission').href=base+'/missions/'+chosen.mission+'#task-'+chosen.task;
    };
    get('take').onchange=()=>choose(Number(get('take').value));
    choose(0);
    get('take').disabled=get('plan').disabled=false;
    compareTakes({root,get,read,choose,stop,locked:()=>busy||drawing()});
  }
  function movement(){
    const kind=get('movement').value,theme=get('scheme').value;
    get('motion-label').textContent=actions[kind]+' · '+palettes[theme][0]+' · Change movement';
    return {kind,theme,step:Number(get('speed').value),scenery:get('scenery').checked,place:get('place').value};
  }
  const placeView=get('place-preview'),paintPlace=renderer();
  function setting(){
    const {clip}=state(),desk=surface(clip.size);
    return {...clip,back:backdrop(desk,get('scheme').value,get('place').value)};
  }
  function previewPlace(){
    if(!placeView.closest('details').open)return;
    const {clip,index}=state(),{width,height}=surface(clip.size);
    placeView.width=Math.round(480*width/Math.max(width,height));
    placeView.height=Math.round(480*height/Math.max(width,height));
    placeView.setAttribute('aria-label',places[get('place').value]+' · Drawing '+(index+1));
    paintPlace(placeView,setting(),index);
  }
  placeView.closest('details').addEventListener('toggle',previewPlace);
  get('movement').onchange=movement;
  get('scheme').onchange=get('place').onchange=()=>{movement();previewPlace()};
  get('apply-place').onclick=()=>{
    if(busy||drawing()||pending())return notice('Finish the current drawing or field first.');
    stop();
    try{
      const next=readClip(setting());
      apply(next);
      notice(places[get('place').value]+' applied to all drawings. Undo to return to the last backdrop.');
    }catch(error){notice(error.message)}
  };
  movement();
  function drawPoses(plan){
    if(busy||drawing())return;
    stop();
    try{
      const sheet=plan?get('plan').value:'';
      if(plan&&!sheet.trim())throw new Error('Enter a timing sheet or choose a proposal.');
      const {clip,insert}=study(state().clip,movement(),sheet);
      apply(clip,insert);
      if(get('ghost').getAttribute('aria-pressed')==='true')get('ghost').click();
      get('play').focus();
      notice(plan?'Stand-in drawings added with the exact holds and labels. Play to check the timing.':
        'Drawings added. Play to check the motion, then change any line or hold.');
    }catch(err){notice(err.message);}
  }
  get('retime').onclick=()=>{
    if(busy||drawing())return;
    stop();
    try{
      const {clip,index}=state();
      apply(retime(clip,get('plan').value),index);
      get('play').focus();
      notice('Timing applied. Your original drawings and notes remain. Use Undo to compare.');
    }catch(err){notice(err.message);}
  };
  get('study').onclick=()=>drawPoses(false);
  get('draw-plan').onclick=()=>drawPoses(true);
  get('apply').onclick=()=>{
    stop();
    try{
      const {clip}=state();
      const next=addTiming(clip,get('plan').value);
      apply(next,next.poses.length===clip.poses.length?0:next.poses[0]===clip.poses[0]?clip.poses.length:0);
      notice('Timing added. Select a pose and draw into it.');
    }catch(err){notice(err.message);}
  };
  for(const link of root.querySelectorAll('a[href^="#"]'))link.onclick=()=>{
    const panel=document.querySelector(link.hash);
    (panel.matches('details')?panel:panel.querySelector('details')).open=true;
  };
  acting({root,get,state,proposals,base,locked:()=>busy||drawing(),apply,stop,notice});
  return {update,previewPlace,frameChange:review.frameChange,locked:()=>busy};
}
