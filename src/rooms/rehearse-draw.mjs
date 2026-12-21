import {routeMap} from './set-map.mjs';
import {camera,measure} from './editor-checks.mjs';

const $=id=>document.getElementById(id);
const fmt=v=>String(Number(v.toFixed(2)));
export function cameraPanel(study,result){
  const render=routeMap($('route'),study),last=study.views.length-1;
  const labels={x:'X · cm',y:'Y · cm',z:'Z · cm',yaw:'Yaw · °',pitch:'Pitch · °',roll:'Roll · °',lens:'Lens · mm'};
  const nodes=Object.keys(labels).map(key=>{
    const row=document.createElement('label'),value=document.createElement('span'),name=document.createElement('span');
    const input=document.createElement('input');
    row.className='compare';name.textContent=labels[key];input.type='number';input.step='any';
    input.id='reading-'+key;input.setAttribute('aria-label',labels[key]+' observed');
    input.oninput=()=>{
      result.camera=null;
      $('pose-result').textContent=practice?'Practice only. Try matching the expected numbers.':'Check your reading again after editing.';
      delete $('pose-result').dataset.error;
    };
    row.append(name,value,input);$('fields').append(row);
    return {key,value,input};
  });
  let i=0,expected,practice=false,prior;
  const output=$('pose-result'),help=output.textContent;
  function frame(n){
    i=Math.max(0,Math.min(last,Math.round(n)));
    practice=false;result.camera=null;expected=camera(study.views[i]);
    $('scrub').value=$('frame').value=i;
    $('prev').disabled=i===0;$('next').disabled=i===last;
    $('position').textContent=last?'Studio '+(i+1)+' of '+(last+1)+' · USD '+i+' · '+(i/24).toFixed(2)+' s':'Start camera · USD 0';
    for(const {key,value,input} of nodes){
      value.textContent=fmt(expected[key]);input.value='';
    }
    $('example').textContent='Try a mismatch';
    output.textContent=help;delete output.dataset.error;
    render(i);
  }
  $('scrub').max=$('frame').max=last;
  $('scrub').disabled=$('frame').disabled=!last;
  $('frame').onchange=()=>{
    const n=$('frame').valueAsNumber;
    if(!Number.isInteger(n)||n<0||n>last||n===i){$('frame').value=i;return;}
    frame(n);
  };
  $('scrub').oninput=()=>frame(Number($('scrub').value));
  $('prev').onclick=()=>frame(i-1);$('next').onclick=()=>frame(i+1);
  $('measure').onclick=()=>{
    result.camera=null;
    try{
      const values=Object.fromEntries(nodes.map(({key,input})=>[key,input.valueAsNumber]));
      const delta=measure(expected,values);
      if(!practice)result.camera={frame:i,...delta};
      output.textContent=(practice?'Practice only · ':'')+(delta.within?'Within tolerance.':'Check units, axis directions, parent transforms and lens.')+
        ' Position '+fmt(delta.cm)+' cm · angle '+fmt(delta.degrees)+'° · lens '+fmt(delta.mm)+' mm.';
      if(delta.within)delete output.dataset.error;else output.dataset.error='';
    }catch(e){output.textContent=e.message;output.dataset.error='';}
  };
  $('example').onclick=()=>{
    if(practice){
      frame(i);
      nodes.forEach(({input},n)=>{input.value=prior.fields[n];});
      result.camera=prior.result;
      output.textContent=prior.text;
      if(prior.error)output.dataset.error='';
      prior=null;
      return;
    }
    prior={fields:nodes.map(n=>n.input.value),result:result.camera,
      text:output.textContent,error:output.hasAttribute('data-error')};
    practice=true;
    for(const {input,key} of nodes)input.value=fmt(expected[key]+(key==='x'?10:0));
    $('example').textContent='Leave practice';
    $('measure').click();
  };
  frame(0);
  return ()=>practice?prior.fields.some(Boolean):nodes.some(({input})=>input.value!=='');
}
