import {adaptFields,adaptationScene} from '../story-lab/sketch.mjs';
import {cueAdvice,publicScene,storyChecks} from '../story-lab/scene.mjs';
import {begin,choose,skip,tick} from '../story-lab/rehearsal.mjs';
import {player} from '../story-lab/player.mjs';

// A rewrite can change all the timings. Reconstruct the same beat with the
// other draft's clock and outcome. A changed button needs a fresh decision.
export function matchCue(scene,previous,cue){
  if(!cue?.mode)return null;
  const {mode,stage,branch,skipped}=cue;
  const start=begin(scene,mode);
  if(stage==='opening')return start;
  if(stage==='reveal')return tick(scene,start,scene.reveal);
  let state=skipped?skip(scene,start):tick(scene,start,scene.handoff);
  if(mode==='play'){
    if(!branch||scene[branch]!==previous[branch])return state;
    state=choose(scene,state,branch);
  }
  return stage==='payoff'?tick(scene,state,scene.reaction):state;
}

function guide(scene,{stage,branch,skipped}){
  if(stage==='opening')return ['opening',1,'Opening','What makes you want to stay for one more shot?'];
  if(stage==='reveal'&&cueAdvice(scene,'clue'))return ['clue',1,'Clue'];
  if(stage==='reveal')return ['line',2,'Dialogue','Does the line add pressure or repeat what you can already see?'];
  if(stage==='choice'&&skipped)return ['reminder',2,'After Skip','Would you understand the risk if these were the first words you saw?'];
  if(stage==='choice'&&!cueAdvice(scene,'left')&&cueAdvice(scene,'right'))return ['right',3,'Player control'];
  if(stage==='choice')return ['left',3,'Player control','Can you tell what each action does without knowing how it ends?'];
  const path=branch==='left'?'A':'B';
  if(stage==='reaction')return [branch+'Reply',4,'Path '+path+' · Now','Is there a visible response to “'+scene[branch]+'”?'];
  return [branch+'Later',4,'Path '+path+' · Later','Does this ending follow from the choice? Try the other path.'];
}

const keys=[...adaptFields,'reminder','leftValue','rightValue'];
function reading(form,fallback={}){
  const values={};
  for(const key of keys)values[key]=form.elements.namedItem(key).value.trim()||fallback[key]||'';
  return values;
}
function prepare(fields){
  const script=adaptationScene(fields,'');
  return {scene:publicScene(script),problem:storyChecks(script).blocks[0]};
}

export function preview(dialog,edit){
  const find=selector=>dialog.querySelector(selector);
  const versions=find('[data-versions]');
  const changed=find('[data-what-changed]');
  const target=find('[data-find-cue]');
  const buttons=dialog.querySelectorAll('[data-version]');
  let scenes,crew,scene,cue,problem,formValue,version;
  const screen=player(find('[data-stage]'),null,{onCue(current){
    cue=current;
    const [key,role,name,hint]=guide(scene,cue);
    const author=crew?.literal&&crew.kept&&current.stage==='payoff'&&scene[key]===crew.kept[current.branch+'Value'];
    const typed=version==='mine'&&(formValue(key)||key==='left'&&formValue('right'));
    const origin=typed?'Your draft':author?'Your outcome':crew?.replies[role]??'Your draft';
    find('[data-credit]').textContent=name+' · '+origin;
    find('[data-lesson]').textContent=cueAdvice(scene,key)||hint;
    const value=scene[key];
    const empty=!formValue(key);
    const choices=current.stage==='choice'&&!current.skipped;
    const copy=empty&&!choices&&crew?.fill[key]===value?()=>crew.useLine(key,value):null;
    target.textContent=copy?'Use this line':choices?'Go to choices':empty?'Open this field':'Edit this cue';
    target.onclick=()=>edit(key,copy);
  }});
  // Do not swap the caption between pointer down and activation, or while
  // the keyboard user is deciding whether to keep the current line.
  target.addEventListener('pointerdown',screen.stop);
  target.addEventListener('focus',screen.stop);
  function showVersion(id){
    version=id;
    const previous=scene;
    scene=scenes[id];
    const pose=previous?matchCue(scene,previous,cue):null;
    find('h2').textContent=scene.title;
    for(const b of buttons)b.setAttribute('aria-pressed',String(id===b.dataset.version));
    changed.textContent=problem?'To compare your draft, fix this first. '+problem:
      id==='crew'?'Switch to compare this moment with your edits.':
      'Your lines with crew suggestions in the gaps.';
    if(pose?.mode==='play'&&cue.branch&&!pose.branch)changed.textContent='The action changed. Choose again in this version.';
    screen.setup(scene,pose);
  }
  for(const button of buttons)button.onclick=()=>showVersion(button.dataset.version);
  return {
    show(form,review){
      crew=review;
      scene=cue=null;
      formValue=key=>form.elements.namedItem(key).value.trim();
      const mine=prepare(reading(form,review?.fill));
      const original=review&&prepare(review.proposed);
      scenes={mine:mine.scene,crew:original?.scene};
      problem=mine.problem;
      const blocked=original?original.problem:mine.problem;
      if(blocked)return blocked;
      const different=original&&Object.keys(mine.scene).some(key=>mine.scene[key]!==original.scene[key]);
      versions.hidden=!different;
      const toggle=find('[data-version=mine]');
      toggle.disabled=!!mine.problem;
      showVersion(original?'crew':'mine');
      return '';
    },
    stop(){screen.stop()}
  };
}
