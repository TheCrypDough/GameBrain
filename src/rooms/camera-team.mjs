import {crewAssignment} from '../bloodshot/crew-client.mjs';
import {cameraBrief,cameraOptions,drawComparison,landmark,closeView} from './camera-inspection.mjs';

export function cameraTeam(get,{redraw,correct}){
  const tools=get('tools'),gate=get('gate'),wipe=get('wipe'),slide=get('slide');
  const detail=get('detail'),guides=get('guides'),status=get('observation');
  const team=get('team'),purpose=get('purpose'),concern=get('concern'),mine=get('mine');
  const fields=Object.keys(cameraOptions);
  let trial,advice,original;

  const assignment=crewAssignment(get,{query:'camera-advice',subject:'comparison',
    ready:()=>!!trial,
    receive({view}){
      if(!fields.every(k=>cameraOptions[k].includes(view[k])))throw Error('Check the suggestion in Workspace.');
      advice=view;
      get('choice').textContent=fields.map(k=>view[k]).join(' · ')+'. The camera and picture stay unchanged.';
    }
  });

  function prepare(){
    assignment.clear();
    advice=original=null;
    mine.hidden=true;
    get('viewbar').hidden=true;
    if(trial){
      const {review,size,locked,walk,film}=trial;
      get('brief').textContent=cameraBrief(purpose.value,review,size,locked,walk,film,concern.value);
    }
  }
  purpose.oninput=concern.oninput=()=>{restore();prepare();redraw();};

  function settings(){
    return Object.fromEntries(fields.map(k=>[k,get(k).value]));
  }
  const number=()=>landmark(trial.review,trial.pairs,detail.value);
  function preview(){
    redraw();
    (trial.review.wide?gate:slide).focus({preventScroll:true});
    get('dialog').scrollTop=0;
  }
  get('theirs').onclick=()=>{
    if(!trial||!advice)return;
    original??={settings:settings(),guides:guides.checked,tools:tools.open,slide:slide.value,wide:trial.review.wide};
    mine.hidden=false;
    mine.textContent='My view';
    if(trial.review.wide)gate.click();
    for(const field of fields)get(field).value=advice[field];
    tools.open=guides.checked=true;
    slide.value='50';
    preview();
  };
  function restore(){
    if(!trial||!original)return;
    for(const field of fields)get(field).value=original.settings[field];
    tools.open=original.tools;
    guides.checked=original.guides;
    slide.value=original.slide;
    if(!!trial.review.wide!==!!original.wide)gate.click();
    original=null;
    mine.textContent='Try their view';
    redraw();
  }
  mine.onclick=()=>{
    if(!original)return get('theirs').click();
    restore();
    preview();
  };
  get('correct').onclick=()=>{
    if(!trial)return;
    correct(number());
    get('scene').focus({preventScroll:true});
    get('dialog').scrollTop=0;
  };
  get('full').onclick=()=>{tools.open=false;preview();};
  tools.ontoggle=redraw;
  tools.oninput=redraw;

  function draw(photo){
    const {review,pairs,size}=trial;
    tools.hidden=!!review.wide;
    status.hidden=!!review.wide||!tools.open;
    get('viewbar').hidden=status.hidden&&mine.hidden;
    if(review.wide){
      wipe.width=review.movie.width;wipe.height=review.movie.height;
      delete wipe.dataset.light;delete wipe.dataset.mono;
      wipe.getContext('2d').drawImage(review.movie,0,0);
      return;
    }
    const active=tools.open?settings():{};
    const i=number();
    const region=tools.open?closeView(review.camera,pairs[i],size,active.zoom):null;
    const blend=active.mode==='Dissolve';
    wipe.setAttribute('aria-label',blend?'Overlapping reference photo and set':'Reference photo on the left, set from the new camera on the right');
    slide.setAttribute('aria-label',blend?'Photo opacity':'Photo coverage');
    drawComparison(wipe,photo,review.still,Number(slide.value)/100,active,region,guides.checked);
    if(!region)return;
    const error=review.misses[i];
    const gap=region.hit?error.toFixed(1)+' px apart':'Set point outside the picture';
    const symbols=guides.checked?(region.hit?' · Circle on photo, cross on set':' · Circle on photo'):'';
    const scale=region.scale.toFixed(1).replace(/\.0$/u,'');
    const limited=active.zoom!=='Full frame'&&region.scale<parseFloat(active.zoom)-.01;
    const line='Pair '+(i+1)+(i===pairs.length-1?' (check)':'')+' · '+gap+' · '+scale+'×'+(limited?' to fit both marks':'')+symbols+'.';
    if(status.textContent!==line)status.textContent=line;
    get('correct').textContent='Correct pair '+(i+1);
  }
  function reset(){
    trial=null;
    tools.open=team.open=false;
    purpose.selectedIndex=concern.selectedIndex=0;
    prepare();
  }
  function open(data){
    reset();
    trial=data;
    detail.replaceChildren(...cameraOptions.detail.map(k=>new Option(k,k)),
      ...data.pairs.map((_,i)=>new Option('Pair '+(i+1)+(i===data.pairs.length-1?' (check)':''),String(i))));
    for(const key of fields)get(key).selectedIndex=0;
    if(!trial.review.usable)detail.value='Largest miss';
    guides.checked=true;
    prepare();
  }
  return {draw,open,reset};
}
