import {firstPlay,readPlay,playSections,sides,fixedMotion} from './inside-rules.mjs';
import {storyRange} from './inside-story.mjs';
import {stageTime,frameAt} from './stage.mjs';

const keyFor=part=>!part?'-1':part.first===part.last?String(part.first):part.first+'-'+part.last;
// A second cutaway can split a previously selected fragment into another
// group. Offer that exact run in the menu without listing every permutation.
export function choiceTiming(plan,clock,fields,was){
  const single=clock.shots.map(({index,start,end})=>({first:index,last:index,start,end}));
  const groups=playSections(plan,clock).filter(p=>p.first!==p.last);
  const options=[...single,...groups];
  const selected={...fields};
  for(const side of sides){
    const key=side+'-shot',value=selected[key];
    if(!was||value==='story'||value==='-1')continue;
    const range=was.options.find(part=>keyFor(part)===value);
    if(!range){selected[key]='missing';continue;}
    if(was.frames!==clock.frames){
      if(was.count!==single.length)selected[key]='missing';
      continue;
    }
    const {start,end}=range;
    let exact=options.find(part=>part.start===start&&part.end===end);
    if(!exact&&groups.some(part=>part.start<=start&&part.end>=end)){
      const first=single.findIndex(part=>part.start===start);
      const last=single.findIndex(part=>part.end===end);
      if(first>=0&&last>first){
        exact={first,last,start,end};
        options.push(exact);
      }
    }
    selected[key]=exact?keyFor(exact):'missing';
  }
  return {selected,timing:{frames:clock.frames,count:single.length,options}};
}

function startingFields(plan,frame,story){
  const cues=story?.cues,range=storyRange(cues,stageTime(plan));
  const defaults=firstPlay(plan);
  const at=cues?cues.handoff-1:frame||defaults.at;
  const sections=playSections(plan);
  const end=sections.findIndex(s=>at<s.end);
  const fields={frame:String(at+1),slot:'a',question:defaults.question};
  for(const [i,key] of sides.entries()){
    for(const field of ['label','gesture','reply'])fields[key+'-'+field]=defaults[key][field];
    fields[key+'-shot']=keyFor(sections[end+i+1]);
    if(cues){
      fields[key+'-label']=cues[key];
      fields[key+'-reply']=cues[key+'Reply'];
      fields[key+'-shot']=range?'story':'-1';
    }
  }
  return fields;
}

function settings(fields,plan,pair,story,options){
  const play=firstPlay(plan);
  if(story)play.name=story.cues.title;
  play.question=fields.question;
  play.slot=fields.slot;
  play.at=Number(fields.frame)-1;
  for(const side of sides){
    const read=key=>fields[side+'-'+key];
    const key=read('shot'),clock=stageTime(plan);
    const range=key==='story'?storyRange(story?.cues,clock):key==='-1'?{first:-1,last:-1}:
      options.find(part=>keyFor(part)===key);
    if(!range)throw Error(key==='story'?'The original story ending no longer fits. Choose a new cut or restore the timing.':
      'Choose an existing shot or group for this action.');
    play[side]={label:read('label'),gesture:read('gesture'),reply:read('reply'),first:range.first,last:range.last};
  }
  return readPlay(play,plan,pair);
}

// Temporarily lend the actual WebGL canvas to the playable scene. The
// renderer, loaded models, stage audio and edit history belong to Film stage.
function lendCanvas(dialog,canvas){
  const original=document.createComment('Stage monitor');
  const label=canvas.getAttribute('aria-label'),index=canvas.getAttribute('tabindex');
  const target=dialog.querySelector('[data-ip-stage]');
  canvas.replaceWith(original);
  canvas.dataset.ipStage='';
  canvas.tabIndex=0;
  canvas.setAttribute('aria-label',target.getAttribute('aria-label'));
  target.replaceWith(canvas);
  return ()=>{
    delete canvas.dataset.ipStage;
    if(index===null)canvas.removeAttribute('tabindex');else canvas.setAttribute('tabindex',index);
    if(label===null)canvas.removeAttribute('aria-label');else canvas.setAttribute('aria-label',label);
    original.replaceWith(canvas);
  };
}

export function trialRoom({button,template,canvas,prepare,save,restore,fail,story}){
  let draft,busy=false;
  button.addEventListener('click',async()=>{
    if(busy||button.disabled)return;
    busy=true;
    const dialog=template.content.querySelector('dialog').cloneNode(true);
    const get=key=>dialog.querySelector('[data-'+key+']');
    const form=dialog.querySelector('form'),fields=form.elements;
    const front=dialog.querySelector('.ip-front'),alert=get('alert');
    const submit=get('save-choice'),panel=form.querySelector('details');
    let player,release,saving=false,closed=false;
    function finish(){
      if(closed)return;
      closed=true;
      player?.close();
      release?.();
      dialog.remove();
      busy=false;
      button.textContent=draft?'Resume choice':'Try a choice';
      restore();
      button.focus({preventScroll:true});
    }
    try{
      const {playPicture}=await import('./inside-player.mjs');
      const view=prepare();
      if(!view){busy=false;return;}
      const {plan,frame,figures,draw,sound,unchanged,issue}=view;
      const pair=figures.length===2,clock=stageTime(plan);
      const initial=startingFields(plan,frame,story);
      const range=storyRange(story?.cues,clock);
      const {selected,timing}=choiceTiming(plan,clock,draft?.values??initial,draft?.timing);
      const {options}=timing;
      const controls=[...form.querySelectorAll('[name]')];
      for(const field of form.querySelectorAll('textarea'))field.addEventListener('input',()=>{field.value=field.value.replace(/[\r\n]+/gu,' ');});
      const values=()=>Object.fromEntries(controls.map(c=>[c.name,c.value]));
      const load=data=>{for(const c of controls)c.value=data[c.name];};
      const revised=draft&&draft.signature!==view.signature;
      let warning=revised?'You changed the scene. Check the actor, frame and both cuts again. ':'';
      fields.slot.options[1].disabled=!pair;
      fields.frame.max=clock.frames;
      get('use-frame').textContent='Use playhead · '+(frame+1);
      for(const key of sides){
        const menu=fields[key+'-shot'];
        menu.add(new Option('End here','-1'));
        for(const part of options){
          const label=part.first===part.last?'Shot '+(part.first+1):'Shots '+(part.first+1)+'–'+(part.last+1)+' · with cutaway';
          menu.add(new Option(label,keyFor(part)));
        }
        const earlier=selected[key+'-shot'];
        if(range||earlier==='story')menu.add(new Option(range?'Story ending · shots '+(range.first+1)+'–'+(range.last+1):'Missing story ending','story'));
        if(!Array.from(menu.options).some(o=>o.value===earlier))menu.add(new Option('Missing shot or group',earlier));
      }
      load(selected);
      const keep=unchanged?'Save rehearsal':'Save scene and rehearsal';
      submit.textContent=keep;
      get('scope').textContent=issue||(unchanged?'Keep this choice with the saved scene.':'Keep the film and choice together as a new private version.')+' You can edit both paths before making a game.';
      panel.open=!!draft||!matchMedia('(max-width: 760px)').matches;
      dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
      dialog.addEventListener('close',finish,{once:true});
      get('return').onclick=()=>dialog.close();
      release=lendCanvas(dialog,canvas);
      document.body.append(dialog);
      dialog.showModal();
      const renderer=Object.assign((...args)=>draw(...args),{close(){}});
      player=playPicture(dialog,{plan,figures,settings:firstPlay(plan),cues:story?.cues},renderer,sound);
      function refresh(changed=false){
        const data=values();
        if(changed)draft={values:data,signature:view.signature,timing};
        let play;
        try{
          play=settings(data,plan,pair,story,options);
        }catch(error){
          player.pause();
          get('ip-story').hidden=true;
          alert.textContent=error.message;
          panel.open=true;
          get('when').textContent='Correct the choice to try this scene.';
          front.inert=submit.disabled=true;
          return;
        }
        alert.textContent=warning;
        submit.disabled=!!issue;
        front.inert=false;
        const slot=play.slot.toUpperCase();
        const locked=fixedMotion(plan[play.slot].avatar);
        get('when').textContent='Watch through frame '+(play.at+1)+' or take control of '+slot+' right away. '+
          (locked?'This model uses its saved movement.':'Try both paths. Back to edit keeps changes in this tab.');
        player.audition(play,play.at);
      }
      form.oninput=()=>refresh(true);
      get('use-frame').onclick=()=>{fields.frame.value=frame+1;refresh(true);};
      get('end-shot').onclick=()=>{
        const selected=Number(fields.frame.value)-1;
        const at=Number.isInteger(selected)&&selected>=0&&selected<clock.frames?selected:frame;
        fields.frame.value=frameAt(plan,at).interval.end;
        refresh(true);
      };
      get('reset-choice').onclick=()=>{
        if(draft&&!window.confirm('Discard your changes to both paths?'))return;
        draft=null;warning='';load(initial);refresh();
      };
      form.onsubmit=async event=>{
        event.preventDefault();
        if(saving||submit.disabled||issue)return;
        player.pause();
        saving=dialog.inert=true;
        alert.textContent='Saving your rehearsal…';
        try{
          await save(settings(values(),plan,pair,story,options),view);
        }catch(error){
          saving=dialog.inert=false;
          alert.textContent=error.message;
        }
      };
      refresh();
    }catch{
      finish();
      fail('Could not open this rehearsal. Check the preview and reopen Film stage.');
    }
  });
  return {pending:()=>!!draft};
}
