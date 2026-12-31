import { compileEdit,readTimedText,clipAt,suggestWindows,modes } from './timeline.mjs';
import {framePicker} from '../bloodshot/study.mjs';
import {watchPreview} from '../bloodshot/watch.mjs';
import { createMonitor,compare } from './monitor.js';
import {labelEditor} from './label-editor.mjs';
import {channelReview} from './channel-review.mjs';
import {pauseReview} from './listen.mjs';

const form=document.querySelector('[data-recording-editor]');
if(form)start(form);
function start(form){
  const config=JSON.parse(form.dataset.recordingEditor),{plan,parent,base}=config;
  const q=s=>form.querySelector(s),field=k=>form.elements.namedItem(k);
  const num=k=>field(k).value===''?NaN:Number(field(k).value);
  const set=(k,v)=>{field(k).value=String(v)};
  const paste=q('[data-paste]'),wordBox=q('[data-words]'),status=q('[data-status]');
  const print=document.querySelector('[data-print]');
  let edit,words=plan?.words??[],ranges=plan?.ranges??[],dirty=false,typing=false,busy=false,windowBefore;
  let retained=new Set(),highlighted,wordPage=0,voiceRequest=0,lastRate=num('fps');
  const history=[];
  const pageSize=240;
  let channels,graphics,labels=plan?.labels??[],labelDraft=false;
  const monitor=createMonitor(form,config.pins,{note,focusWord,moved:(frame,original)=>{
    channels?.moved(frame);graphics?.paint(frame,original);
  },duration:()=>{
    if(!parent&&!words.length&&!ranges.length&&!labels.length&&!field('to').dataset.chosen&&monitor.size())set('to',monitor.size());
    refresh();
  }});
  function stopVideo(){
    monitor.stop();
    for(const movie of document.querySelectorAll('.ed-players video'))movie.pause();
  }
  const pauses=pauseReview(q('[data-pauses]'),config,{stop:()=>{stopVideo();channels?.stop()},
    seek:n=>{monitor.seek(n);q('[data-view]').scrollIntoView({block:'nearest'});},
    apply:cut=>{
      if(busy||typing||revising||JSON.stringify(compileEdit(current()).plan)!==JSON.stringify(plan))
        return note('Finish the current change before shortening a pause.',true);
      if(!changeList([...ranges,cut]))return;
      monitor.seek(Math.max(plan.from,cut.from-plan.fps));
      q('[data-undo]').focus();
      note('Shorter pause in the draft. Check the action before you save or undo.');
    }
  });
  channels=channelReview(q('[data-channels]'),config,{
    stop:()=>{stopVideo();pauses?.stop()},
    position:()=>monitor.position,
    side:()=>field('micChannel').value,
    apply:side=>{
      if(busy||typing||revising){
        note('Finish the current change before choosing a side.',true);
        return false;
      }
      remember();set('micChannel',side);changed(true);refresh();
      return true;
    }
  });
  function lockSource(){
    const fixed=!!parent||!!(words.length||ranges.length||labels.length||typing||labelDraft);
    field('main').disabled=fixed&&!!field('main').value;
    field('fps').disabled=fixed;
  }
  graphics=labelEditor(q('[data-labels]'),q('[data-label-overlay]'),{
    note,position:()=>monitor.position,sketch:monitor.sketch,stop:stopVideo,
    pending(active){labelDraft=active;lockSource();lockActions();},
    apply:items=>{
      if(busy||typing||revising)return note('Finish the current change before updating a label.',true);
      remember();labels=items;changed();refresh();
      return true;
    },
    show:frame=>{
      q('[data-raw]').checked=false;monitor.seek(frame);
      q('[data-play]').focus({preventScroll:true});q('[data-view]').scrollIntoView({block:'center'});
    }
  });
  function note(text,error=false){status.textContent=text;status.toggleAttribute('data-error',error)}
  function lockActions(){
    if(!print)return;
    print.querySelector('.ed-dirty').hidden=!dirty&&!labelDraft;
    for(const action of print.querySelectorAll('form button'))action.disabled=dirty||labelDraft||busy;
  }
  function changed(onlyChannel=false){
    pauses?.update(null);
    if(!onlyChannel)channels?.update(null);
    dirty=true;
    lockActions();
  }
  function current(){
    const out={main:field('main').value,screen:field('screen').value,bed:field('bed').value,mic:field('mic').value,
      micChannel:field('micChannel').value,title:field('title').value.trim()||'Untitled',format:field('format').value,ranges,words,labels};
    for(const k of ['fps','from','to','micOffset','screenOffset','bedOffset','micGain','bedGain'])out[k]=num(k);
    return out;
  }
  const seconds=f=>(f/num('fps')).toFixed(5).replace(/\.?0+$/u,'');
  function pasteWords(){
    paste.value=words.map(w=>seconds(w.from)+' '+seconds(w.to)+' '+w.text).join('\n');
    typing=false;
  }
  function focusWord(frame,original){
    let l=0,r=words.length;
    while(l<r){
      const m=(l+r)>>1;
      if(words[m].to<=frame)l=m+1;else r=m;
    }
    const row=words[l];
    const included=original||retained.has(row?.from);
    const sub=q('[data-sub]');
    sub.hidden=!row||row.from>frame||!included;
    if(!sub.hidden)sub.textContent=row.text;
    const index=!row||row.from>frame?-1:l;
    if(highlighted?.dataset.word===String(index))return;
    highlighted?.removeAttribute('data-on');
    highlighted=wordBox.querySelector('[data-word="'+index+'"]');
    highlighted?.setAttribute('data-on','');
  }
  function button(label,action,quiet=true){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=action;
    if(quiet)b.className='quiet';
    return b;
  }
  function remember(){
    history.push({words,ranges,labels,from:field('from').value,to:field('to').value,
      side:field('micChannel').value,input:field('mic').value||field('main').value});
    if(history.length>30)history.shift();
  }
  let revising;
  function finishRevision(){
    revising=null;
    q('[data-change]').textContent='Apply change';
    q('[data-leave]').hidden=true;
    field('why').value='';
  }
  q('[data-leave]').onclick=()=>{finishRevision();pauses?.update(typing?null:edit);channels.update(typing?null:edit);};
  function revise(range){
    pauses?.update(null);channels.update(null);
    revising=range;
    mark(range.from,range.to);
    field('kind').value=range.kind;
    field('why').value=range.why;
    q('[data-change]').textContent='Update range';
    q('[data-leave]').hidden=false;
    field('start').focus();
  }
  function changeList(list){
    try{compileEdit({...current(),ranges:list})}
    catch(error){note(error.message,true);return false}
    remember();ranges=list;finishRevision();changed();refresh();
    return true;
  }
  function mark(from,to){
    set('start',from);set('end',to);monitor.seek(from);
  }
  function toggleWord(w){
    if(revising)finishRevision();
    mark(w.from,w.to);
    const index=ranges.findIndex(r=>r.kind==='cut'&&r.from===w.from&&r.to===w.to);
    if(index>=0)return changeList(ranges.filter((_,i)=>index!==i));
    if(ranges.some(r=>r.kind==='cut'&&r.to>w.from&&r.from<w.to))
      return note('This phrase sits inside a longer cut. Restore that range below first.',true);
    if(w.from<num('from')||w.to>num('to'))return note('Extend the edit window to include this phrase.',true);
    if(changeList([...ranges,{kind:'cut',from:w.from,to:w.to,why:field('why').value.trim()||'Transcript cut'}]))
      field('why').value='';
  }
  function showWords(){
    const savedScroll=wordBox.scrollTop;
    wordBox.replaceChildren();
    highlighted=null;
    q('[data-count]').textContent=words.length?words.length+' timed items':'Optional';
    const flags=new Set(edit?.risks.map(r=>r.from));
    retained=new Set(edit?.kept.map(w=>w.from));
    const risks=q('[data-risks]');
    risks.textContent=edit?.risks.length?'Check '+edit.risks.length+' possible changes in meaning or split phrases. '+
      edit.risks.slice(0,4).map(w=>'“'+w.text.slice(0,32)+'” at '+w.from).join(' · ')+'. Incomplete phrases are omitted from captions.':'';
    const hint=document.createElement('p');
    hint.textContent=words.length?'Tap a word or phrase to cut its exact interval. Tap again to restore.':
      'Cut by time below, or add a transcript to edit the words directly.';
    wordBox.append(hint);
    if(!words.length)return;
    const start=Math.min(Math.floor((words.length-1)/pageSize),wordPage)*pageSize;
    const turn=page=>{wordPage=page;showWords();wordBox.scrollTop=0};
    if(start)wordBox.append(button('← Earlier words',()=>turn(start/pageSize-1)));
    for(const [i,w] of words.slice(start,start+pageSize).entries()){
      const b=button(w.text,()=>{toggleWord(w);wordBox.querySelector('[data-word="'+(start+i)+'"]')?.focus({preventScroll:true})},false);
      b.dataset.word=String(start+i);
      b.title='Source '+w.from+'–'+w.to;
      const outside=w.to<=num('from')||w.from>=num('to');
      const removed=!outside&&edit&&!retained.has(w.from);
      b.setAttribute('aria-pressed',String(!!removed));
      b.toggleAttribute('data-risk',flags.has(w.from));
      b.toggleAttribute('data-outside',outside);
      b.toggleAttribute('data-muted',!!removed&&clipAt(edit,w.from)?.muted);
      wordBox.append(b);
    }
    if(start+pageSize<words.length)wordBox.append(button('Later words →',()=>turn(start/pageSize+1)));
    wordBox.scrollTop=savedScroll;
  }
  function showChanges(){
    const box=q('[data-changes]');
    box.replaceChildren();
    for(let i=ranges.length-1;i>=0;i--){
      const r=ranges[i],row=document.createElement('div');
      const b=button(modes[r.kind]+' · '+r.from+'–'+r.to,()=>revise(r));
      b.title='Change timing, action or reason';
      const why=document.createElement('small');
      why.textContent=r.why;
      b.append(why);
      row.append(b,button('Restore',()=>changeList(ranges.filter((_,n)=>n!==i))));
      box.append(row);
    }
    const candidates=q('[data-candidates]');
    candidates.replaceChildren();
    if(edit){
      const options=windowBefore?.options??suggestWindows(edit);
      for(const [i,c] of options.entries()){
        const sample=words.find(w=>w.to>c.from&&w.from<c.to)?.text.slice(0,40);
        const label=['Opening','Middle','Closing'][i]+' · '+seconds(c.from)+'–'+seconds(c.to)+'s'+(sample?' · '+sample:'');
        candidates.append(button(label,()=>{
          windowBefore??={options,from:num('from'),to:num('to')};
          setWindow(c.from,c.to);
        }));
      }
    }
    q('[data-revert]').hidden=!windowBefore;
  }
  function setWindow(from,to){
    remember();set('from',from);set('to',to);field('to').dataset.chosen='1';
    changed();refresh();monitor.seek(from);
  }
  function refresh(){
    let message='';
    try{edit=compileEdit(current())}
    catch(error){edit=null;message=error.message}
    lockSource();
    graphics.update(edit,labels);
    q('[data-undo]').disabled=!history.length;
    showWords();showChanges();
    pauses?.update(typing||revising?null:edit);
    channels.update(typing||revising?null:edit);
    monitor.update(edit);
    if(!field('main').value)return note('Choose a recording. Pin more videos in the Library.');
    if(!edit)return note(message,true);
    if(monitor.size()&&edit.plan.to>monitor.size())return note('The primary recording ends at '+monitor.size()+'. Shorten the edit or choose Full recording.',true);
    note(seconds(edit.length)+'s · '+edit.removed+' frames removed'+(dirty?' · Unsaved changes':'')+
      (edit.plan.micGain>100?' · Preview caps speech at 100%':''));
  }
  for(const node of form.querySelectorAll('[name]')){
    if(['why','start','end','kind'].includes(node.name))continue;
    node.addEventListener('input',()=>{
      changed();
      if(node.name==='title')return;
      if(node.name==='mic'||(node.name==='main'&&!field('mic').value))set('micChannel','');
      if(node.name==='to')node.dataset.chosen='1';
      if(node.name==='fps'&&num('fps')!==lastRate){
        for(const k of ['from','to','start','end','micOffset','bedOffset','screenOffset'])
          if(Number.isFinite(num(k)))set(k,Math.round(num(k)*num('fps')/lastRate));
        lastRate=num('fps');history.length=0;windowBefore=null;
      }
      if(['main','screen','mic','bed'].includes(node.name)){
        if(node.name==='main'){delete field('to').dataset.chosen;set('from',0);history.length=0;windowBefore=null}
        monitor.load();
      }
      if(['mic','micOffset','main','fps'].includes(node.name))voiceRequest++;
      refresh();
    });
  }
  q('[data-in]').onclick=()=>{
    set('start',monitor.position);
    if(!(num('end')>monitor.position))set('end',monitor.position+1);
  };
  q('[data-out]').onclick=()=>set('end',monitor.position+1);
  q('[data-full]').onclick=()=>{
    if(!monitor.size())return note('Load the primary recording first.',true);
    windowBefore=null;setWindow(0,monitor.size());
  };
  q('[data-change]').onclick=()=>{
    const kind=field('kind').value;
    const why=field('why').value.trim()||modes[kind];
    const next={kind,from:num('start'),to:num('end'),why};
    if(next.to<=num('from')||next.from>=num('to'))return note('Choose a range that touches your edit window.',true);
    changeList(revising?ranges.map(r=>r===revising?next:r):[...ranges,next]);
  };
  q('[data-undo]').onclick=()=>{
    if(labelDraft)return note('Place or discard the label before undoing.',true);
    const old=history.pop();
    if(!old)return;
    finishRevision();
    words=old.words;ranges=old.ranges;labels=old.labels;windowBefore=null;
    set('from',old.from);set('to',old.to);
    set('micChannel',old.input===(field('mic').value||field('main').value)?old.side:'');
    if(!typing)pasteWords();
    changed();refresh();
  };
  q('[data-revert]').onclick=()=>{
    const {from,to}=windowBefore;
    windowBefore=null;setWindow(from,to);
  };
  paste.oninput=()=>{
    typing=true;voiceRequest++;changed();
    field('main').disabled=field('fps').disabled=true;
  };
  q('[data-reset-text]').onclick=()=>{voiceRequest++;pasteWords();refresh()};
  q('[data-apply]').onclick=()=>{
    try{
      const intervals=readTimedText(paste.value,num('fps'));
      remember();words=intervals;wordPage=0;
      voiceRequest++;changed();pasteWords();refresh();
      q('[data-import]').open=false;
    }catch(error){note(error.message,true)}
  };
  async function post(path,fields){
    const reply=await fetch(path,{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams(fields)});
    if(!reply.headers.get('content-type')?.includes('application/json'))throw new Error('Check your sign-in before retrying.');
    const result=await reply.json();
    if(!reply.ok)throw new Error(result.error||'Check the fields and try again.');
    return result;
  }
  const transcribe=q('[data-transcribe]');
  if(transcribe)transcribe.onclick=async()=>{
    if(typing)return note('Apply or discard the text draft first.',true);
    const {mic,main,fps,micOffset}=current();
    if(!(mic||main))return note('Choose a recording first.',true);
    const ticket=++voiceRequest;
    transcribe.disabled=true;
    note('Listening locally. Your saved edit is untouched.');
    try{
      const result=await post(base+'/words',{source:mic||main,fps,offset:mic?micOffset:0});
      if(ticket!==voiceRequest)return note('The recording or draft changed. Transcribe again.',true);
      paste.value=result.words.map(w=>seconds(w.from)+' '+seconds(w.to)+' '+w.text).join('\n');
      paste.oninput();
      note('Check the timed words and choose Apply transcript.');
    }catch(error){note(error.message,true)}
    finally{transcribe.disabled=false}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    if(labelDraft){
      q('[data-labels]').open=true;q('[data-label-name]').focus();
      return note('Place or discard the label draft before saving.',true);
    }
    if(revising)return note('Update the selected range or cancel its changes before saving.',true);
    if(typing)return note('Apply or discard your transcript draft before saving.',true);
    if(transcribe?.disabled)return note('Wait for the local transcript before saving.',true);
    const copy=e.submitter===q('[data-copy]');
    const before=current();
    if(!field('title').value.trim())return note('Name the edit first.',true);
    try{
      const {plan:normalized}=compileEdit(before);
      if(monitor.size()&&before.to>monitor.size())throw new Error('Shorten the edit to the primary recording.');
      const payload={...normalized,id:config.next,parent:copy?undefined:parent,copyOf:copy?parent:undefined};
      pauses?.stop();channels.stop();busy=true;stopVideo();form.inert=true;lockActions();note('Saving this version…');
      const {id}=await post(base,{data:JSON.stringify(payload)});
      dirty=false;location.assign(base+'/'+id+'#print');
    }catch(error){note(error.message,true);busy=false;form.inert=false;lockActions()}
  };
  if(print){
    for(const node of print.querySelectorAll('form'))node.onsubmit=event=>{
      if(dirty||labelDraft||busy){event.preventDefault();return note('Save your changes first.',true)}
      stopVideo();pauses?.stop();channels.stop();
      if(node.action.endsWith('/render')){
        const status=node.querySelector('[role=status]');
        status.textContent='Rendering on this Studio host…';
        busy=true;form.inert=true;lockActions();
      }
    };
    const savedEdit=compileEdit(plan);
    compare(print,config.previous,savedEdit,monitor.stop);
    const clearInspection=framePicker(print.querySelector('[data-study-picker]'),()=>{
      const player=print.querySelector('.ed-players figure:last-child video');
      const {length,plan:{fps}}=savedEdit;
      const frame=Math.floor((player?.currentTime??0)*fps);
      player?.pause();
      return ['r',fps,Math.min(frame,length-1),length];
    });
    const watch=print.querySelector('[data-watch]');
    const resetWatch=watchPreview(watch,{
      stop(){stopVideo();pauses?.stop();channels.stop();},
      goToFrame(frame){
        const movie=print.querySelector('.ed-players figure:last-child video');
        movie.pause();
        movie.currentTime=(frame+.25)/plan.fps;
        movie.focus({preventScroll:true});
        movie.scrollIntoView({block:'center'});
      },
      playhead:()=>Math.floor((print.querySelector('.ed-players figure:last-child video')?.currentTime??0)*plan.fps)
    });
    if(watch){
      form.addEventListener('input',resetWatch);
      if(clearInspection)form.addEventListener('input',clearInspection);
      watch.closest('[data-ed-bloodshot]').addEventListener('toggle',event=>{
        if(event.target===watch.closest('[data-ed-bloodshot]')&&!event.target.open)watch.dispatchEvent(new Event('pause-preview'));
      });
    }
  }
  window.addEventListener('beforeunload',event=>{
    if(dirty||labelDraft){event.preventDefault();event.returnValue=''}
  });
  window.addEventListener('pageshow',e=>{if(e.persisted){busy=false;form.inert=false;lockActions()}});
  form.hidden=false;
  monitor.load();pasteWords();refresh();
  const target=parent&&/^#source-frame-(\d{1,6})$/u.exec(location.hash);
  const frame=target?Number(target[1]):num('from');
  monitor.seek(frame>=num('from')&&frame<num('to')?frame:num('from'));
}
