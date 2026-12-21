import {cameraPanel} from './rehearse-draw.mjs';
import {inputs,graphs} from './rehearse-files.mjs';
import {timings} from './rehearse-timing.mjs';

const $=id=>document.getElementById(id);
const study=JSON.parse($('study').textContent);
const result={format:'gamebrain.local-editor-check.v1',source:study.layers,target:study.target,
  extracted:{layers:null,maps:null},nativeAcceptance:'unverified',build:null,camera:null,graph:null,timing:[null,null],files:{}};
const fmt=v=>Number(v.toFixed(2));
const check=b=>b===null?'missing':b?'matches':'differs';

function lines(){
  const {build:b,camera:p,graph:g,timing:captures}=result;
  const status=group=>group?(group.match?group.count+' match':group.differences.length+' differ'):'unchecked';
  return [
    ['Extracted files','Layers '+status(result.extracted.layers)+
      (Object.keys(study.maps).length?' · textures '+status(result.extracted.maps):' · no textures in this export')],
    ['Editor file',b?b.version+' · '+b.channel+' · '+(b.match?'target version':'check build selection'):
      'No Build.version selected. Results are unassigned.'],
    ['Camera reading',p?'USD frame '+p.frame+' · '+(p.within?'within tolerance':'check placement')+
      ' · '+fmt(p.cm)+' cm, '+fmt(p.degrees)+'°, '+fmt(p.mm)+' mm difference.':'No measured camera reading.'],
    ['Graph comparison',g?'One numeric difference at line '+g.line+'. Readback '+check(g.readback)+
      '. Rollback '+check(g.restored)+'.':'No single numeric difference verified.'],
    ...captures.map((run,i)=>[i?'Repeat':'Baseline',run?
      (run.source==='browser'?'Browser · '+run.label:'Frame table')+' · '+run.count+' samples at a '+run.fps+
        ' fps target · P95 '+fmt(run.p95)+' ms · '+run.over+' over budget.':'No capture.'])
  ];
}

function prompt(){
  return ['Review the same shot in a private GameBrain set. The target is Unreal '+result.target+'.',
    'These local checks use supplied files and readings. No native editor operation or release is verified.',
    ...lines().map(([label,line])=>label+' · '+line),
    'Unreal Specialist, identify one import or rollback check. Blender Camera and Shots Specialist, suggest a reference view for the same moment. Performance QA Specialist, design one repeatable timing test. Explain the first step to a new creator. Ask before changing any settings or project.'].join('\n');
}

function save(name,text,type){
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(new Blob([text],{type}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const tabs=Array.from(document.querySelectorAll('[data-view]'));
$('target').textContent=study.target;
const hasReading=cameraPanel(study,result);
const {picker,reading}=inputs(result,study,hasReading,()=>{if(!$('summary').hidden)report();});
graphs(result,picker);
timings(result,picker);

function report(){
  const el=$('checks');
  el.replaceChildren();
  for(const [name,line] of lines()){
    const key=document.createElement('dt'),value=document.createElement('dd');
    key.textContent=name;value.textContent=line;el.append(key,value);
  }
  $('report-result').textContent=reading()?'Reading your files…':'';
  $('report').disabled=$('brief').disabled=reading();
}

for(const tab of tabs)tab.onclick=()=>{
  for(const button of tabs){
    button.setAttribute('aria-pressed',String(button===tab));
    $(button.dataset.view).hidden=tab!==button;
  }
  if(tab.dataset.view==='summary')report();
};
$('report').onclick=()=>{
  if(reading())return;
  save('editor-check.json',JSON.stringify(result,null,2)+'\n','application/json');
  $('report-result').textContent='Check the downloaded file before sharing it.';
};
$('brief').onclick=()=>{
  if(reading())return;
  save('crew-question.txt',prompt()+'\n','text/plain');
  $('report-result').textContent='A question is ready to review. No messages sent.';
};
