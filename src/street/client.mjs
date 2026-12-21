import { player } from './player.mjs';
import { filmControls } from '../film-print/controls.mjs';
import { ranges,layout,street,changes } from './plan.mjs';

const root=document.querySelector('[data-ll]');
const by=name=>root.querySelector('[data-'+name+']');
const edit=by('layout-edit');
filmControls(root,'The film could not be confirmed. Reopen the saved street to check for a result. Check the local renderer before trying again.');
const current=JSON.parse(root.dataset.current);
const previous=edit?current:JSON.parse(root.dataset.old);
const labels=Object.keys(ranges),config=street(current);
const baseline=previous&&layout(previous);
const view=player(by('lane'),config,{previous:baseline,onGrip:edit?grip:null});
const field=key=>edit.elements.namedItem(key);
if(edit) {
  let timer;
  function read(){
    const controls=Object.fromEntries([...labels,'time','pack'].map(key=>[key,field(key).value]));
    for(const key of labels) {
      const output=by('value='+key);
      if(output)output.textContent=controls[key]+' m';
    }
    let next;
    try {
      next=street({...config,...controls});
      const {moved,lift}=changes(baseline,layout(next));
      by('moved').textContent=moved.length+' of 14 buildings move · Lighthouse stays in place'+(lift ? ' · Height change '+lift+' m':'');
    } catch(error) { by('moved').textContent=error.message;return; }
    clearTimeout(timer);
    timer=setTimeout(()=>view.replace(next),65);
  }
  edit.addEventListener('input',event=>{
    if(event.target.name!=='name'&&event.target.name)read();
  });
  by('map-view').onclick=()=>{view.show('map');by('viewport').scrollIntoView({block:'center'});};
  by('restore').onclick=()=>{
    for(const [name,value] of Object.entries(config))field(name).value=value;
    read();
  };
  by('recipe').onchange=async event=>{
    const file=event.target.files[0];
    if(!file)return;
    const status=by('import-result');
    try {
      if(file.size>300000)throw Error();
      const data=JSON.parse(await file.text());
      if(data.format!=='GameBrain street set'||data.version!==1)throw Error();
      const values=street(data.settings);
      for(const [key,value] of Object.entries(values))field(key).value=value;
      read();
      status.textContent='Loaded the layout settings. Review and save as a new private version.';
    } catch {
      status.textContent='Choose a valid Street set JSON download, up to 300 kB.';
    }
    event.target.value='';
  };
  read();
}
function grip(key,x) {
  const input=field(key);
  if(input.value!==String(x)) { input.value=String(x); input.dispatchEvent(new Event('input',{bubbles:true})); }
}
if(by('compare'))by('compare').onchange=()=>view.compare(by('compare').checked);
if(by('make-copy'))by('make-copy').onsubmit=()=>{by('build-note').textContent='Preparing the single-file game. Keep this page open.';};
for(const form of root.querySelectorAll('[data-keep-kit]'))form.onsubmit=()=>{
  form.querySelector('[data-progress]').textContent='Preparing private files on the Studio computer. Keep this page open.';
  form.querySelector('button').disabled=true;
};
window.addEventListener('pageshow',()=>{
  for(const form of root.querySelectorAll('[data-keep-kit]')){
    form.querySelector('button').disabled=false;
    form.querySelector('[data-progress]').textContent='';
  }
});
