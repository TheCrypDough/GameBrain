import {openingPlayer} from './first-player.mjs';
import {firstExcerpts,readingFrames,seconds} from './first-look.mjs';

export function openingDesk(root,canOpen){
  const launch=root.querySelector('[data-look-open]');
  if(!launch)return;
  const fields=root.querySelector('[data-lines]').elements;
  const template=root.querySelector('[data-look-template]');
  const panel=template.content.firstElementChild.cloneNode(true);
  root.append(panel);
  const get=k=>panel.querySelector('[data-look-'+k+']');
  const first=get('first'),last=get('last'),delay=get('delay'),art=get('art'),copy=get('keep');
  const player=openingPlayer(panel,n=>{delay.value=n;refresh()});
  let edited=false,previous;
  function refresh(){
    const frames=delay.valueAsNumber;
    get('time').textContent=seconds(frames)+' · '+frames+'f';
    delay.setAttribute('aria-valuetext',seconds(frames)+' or '+frames+' frames');
    const plan=player.reset({opening:first.value,clue:last.value,frames,look:art.value});
    copy.disabled=!plan;
    const hint=get('hint');
    hint.textContent=!plan?'You can rewrite either line here.':plan.cut<readingFrames(plan.opening)?
      'A quick cut. Can you finish the line before the reveal?':'Play to choose the moment yourself and test it in the film.';
  }
  function desk(){
    return {opening:fields.opening.value,clue:fields.clue.value};
  }
  function open(){
    if(!canOpen()||panel.open)return;
    const lines=desk(),stamp=JSON.stringify(lines);
    if(!edited&&stamp!==previous){
      const draft=Boolean(lines.opening||lines.clue);
      const source=root.querySelector('[data-sources]');
      const pitch=source?JSON.parse(source.dataset.sources)[0]?.body:'';
      const words=draft?lines:firstExcerpts(pitch||'');
      first.value=words.opening;
      last.value=words.clue;
      delay.value=readingFrames(first.value);
      get('intro').textContent=draft?'A copy of the two lines on your desk.':!pitch?
        'Write a first line and something that changes it.':
        first.value&&last.value?'Two excerpts from your private pitch. Edit either line.':
        'Start from the pitch. Write any missing line in your own words.';
      previous=stamp;
    }
    refresh();
    panel.showModal();
    panel.scrollTop=0;
    panel.querySelector('h2').focus({preventScroll:true});
  }
  for(const field of [first,last,delay,art])field.addEventListener('input',()=>{
    if(field===first||field===last)edited=true;
    refresh();
  });
  copy.onclick=()=>{
    if(copy.disabled||!canOpen())return;
    const before=desk();
    if((before.opening&&before.opening!==first.value.trim()||before.clue&&before.clue!==last.value.trim())&&
       !confirm('Replace Opening and Clue with these two lines? Your other fields stay as they are.'))return;
    fields.opening.value=first.value.trim();
    fields.clue.value=last.value.trim();
    edited=false;
    previous=JSON.stringify(desk());
    get('intro').textContent='A copy of the two lines on your desk.';
    fields.opening.dispatchEvent(new Event('input',{bubbles:true}));
    fields.clue.dispatchEvent(new Event('input',{bubbles:true}));
    panel.close();
    fields.opening.focus();
  };
  get('close').onclick=()=>panel.close();
  panel.addEventListener('close',()=>{
    player.stop();
    if(!root.contains(document.activeElement))launch.focus();
  });
  launch.onclick=open;
  launch.disabled=false;
  if(location.hash==='#opening')open();
  return {leaving:()=>edited?'Your two opening lines have edits in this tab. Copy them before leaving to keep them.':''};
}
