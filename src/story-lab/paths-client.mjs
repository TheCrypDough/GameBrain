import {playPaths} from './path-player.mjs';
import {stageWalk} from '../rooms/story-stage.mjs';
import {movieControls} from './movie-client.mjs';
import {filmControls} from '../film-print/controls.mjs';

const review=document.querySelector('[data-route-review]');
if(review)filmControls(review);

const route=document.querySelector('[data-route-film]');
let completed;
if(route){
  const menu=route.elements.subject,use=route.querySelector('[data-use-route]');
  const blender=route.querySelector('[data-route-blender]');
  function update(){
    const {name,frames}=menu.selectedOptions[0].dataset;
    if(blender){
      blender.disabled=menu.selectedOptions[0].dataset.staged!=='true';
      route.querySelector('[data-route-set-tip]').textContent=blender.disabled?
        'Stage and approve every set on this route for Blender.':'Blender includes the chosen 3D sets and captions. Check them before sharing.';
    }
    route.querySelector('progress').max=Number(frames);
    route.querySelector('output').textContent=name+' · '+frames+' frames at 24 fps';
  }
  menu.addEventListener('change',update);
  window.addEventListener('pageshow',update);
  completed=routeKey=>{
    const match=[...menu.options].find(row=>row.dataset.route===routeKey);
    if(!match)return;
    use.hidden=false;
    use.onclick=()=>{
      menu.value=match.value;
      update();
      menu.focus();
    };
  };
  update();
}
movieControls(document);

const run=document.querySelector('[data-story-run]');
if(run){
  const notes=[...document.querySelectorAll('[data-lessons] [data-lesson]')];
  const onScene=index=>{
    notes.forEach((item,i)=>{
      item.open=false;
      item.hidden=i!==index;
    });
  };
  const player=playPaths(run,JSON.parse(run.dataset.storyRun),stageWalk,{onScene,onComplete:completed});
  for(const note of notes)note.addEventListener('toggle',()=>{
    if(note.open&&!note.hidden)player.pause();
  });
}

const form=document.querySelector('[data-path-form]');
if(form){
  const passage=document.querySelector('details[data-reading-path]');
  if(passage&&location.hash==='#read')passage.open=true;
  const menus=[...form.querySelectorAll('select')];
  const reminder=document.querySelector('[data-path-refresh]');
  function checkPreview(){
    if(!reminder)return;
    const edited=menus.some(menu=>menu.value!==(menu.querySelector('option[selected]')?.value||''));
    const build=document.querySelector('[data-path-build]'),saved=document.querySelector('[data-path-saved]');
    if(build)build.disabled=edited;
    if(saved)saved.hidden=edited;
    const tests=document.querySelector('[data-test-paths]');
    if(tests)tests.hidden=edited;
    if(route)route.hidden=edited;
    const movie=document.querySelector('[data-path-movie]');
    if(movie)movie.hidden=edited;
    const engines=document.querySelector('[data-path-engines]');
    if(engines)engines.hidden=edited;
    const reading=document.querySelector('[data-reading-path]');
    if(reading){
      reading.hidden=edited;
      const consent=reading.querySelector('[name=passage]');
      if(edited&&consent)consent.checked=false;
    }
    reminder.hidden=!edited;
  }
  for(const menu of menus){
    const show=()=>{
      const item=menu.selectedOptions[0];
      const line=menu.closest('section').querySelector('[data-next-line]');
      line.textContent=item.dataset.opening||'The story ends here.';
      line.classList.toggle('sp-quote',!!menu.value);
      checkPreview();
    };
    menu.addEventListener('change',show);
    show();
  }
  for(const button of document.querySelectorAll('[data-reuse-paths]')){
    button.onclick=()=>{
      for(const side of ['left','right']){
        const menu=form.elements[side];
        menu.value=button.dataset[side];
        menu.dispatchEvent(new Event('change'));
      }
      form.elements.left.focus();
    };
    button.hidden=false;
  }
  window.addEventListener('pageshow',checkPreview);
}
