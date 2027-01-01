import {readTracking,byteLimit} from './earth-tracking.mjs';
import {flightPlan,measureFlight,placeFlight,plotFlight} from './terrain-map.mjs';

const panel=document.querySelector('[data-flight-plan]');
const form=panel.closest('form'),fields=form.elements,camera=fields.cameraVersion;
const element=key=>panel.querySelector('[data-flight-'+key+']');
const note=element('note'),frame=element('frame'),point=element('point');
const group=element('controls'),back=element('undo');
let flight,request,version,undo;
const grid=()=>({west:fields.west.valueAsNumber,south:fields.south.valueAsNumber,
  span:fields.span.valueAsNumber,cols:Number(fields.tileColumns.value),rows:Number(fields.tileRows.value)});
const decimal=n=>n.toFixed(9).replace(/\.?0+$/u,'');
const units=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const meters=n=>units.format(Math.abs(n)<.05?0:n)+' m';
const index=()=>Number(frame.value)-1;
const target=()=>flight.marks[point.selectedIndex-1];
const place=()=>target()?.point??flight.route[index()];
const conflict=()=>Boolean(fields.longitude.value||fields.latitude.value);

function draw(){
  if(!flight)return;
  const spec=grid(),here=place(),mark=target();
  const spot=mark?mark.name:'Frame '+frame.value;
  element('clock').textContent='Camera frame '+frame.value+' of '+flight.route.length;
  element('where').textContent=spot+' · '+meters(here[0])+' E, '+meters(here[1])+' N';
  element('center').textContent=mark?'Center on landmark':'Center on frame';
  element('fit').textContent=mark?'Fit flight and landmark':'Fit whole flight';
  let area;
  try{
    area=measureFlight(flight,spec);
    const count=area.marked.filter(Boolean).length;
    element('report').textContent=meters(area.w)+' × '+meters(area.h)+' · '+
      area.frames+' of '+flight.route.length+' camera positions over the ground'+
      (flight.marks.length?' · '+count+' of '+flight.marks.length+' landmarks inside':'')+'.';
    element('check').textContent=spot+(area.covers(here)?' is inside.':' is outside the region.');
  }catch(error){
    element('report').textContent=error.message;
    element('check').textContent='';
  }
  plotFlight(element('map'),flight,spec,area,index(),point.selectedIndex-1);
  element('conflict').hidden=!conflict();
  back.hidden=!undo;
}

function apply(fit){
  if(!flight||version!==camera.value)return;
  try{
    const p=place();
    const proposal=placeFlight(fit?[...flight.route,p]:[p],grid(),fit);
    undo={west:fields.west.value,south:fields.south.value,span:fields.span.value};
    for(const [key,n] of Object.entries(proposal))fields[key].value=decimal(n);
    note.textContent=fit?'Updated the edges and tile width. Review the bounds before building.':
      'Moved the grid around the point, keeping all edges within 50 km of the origin.';
    draw();
  }catch(error){note.textContent=error.message;}
}

async function openFlight(){
  if(flight&&version===camera.value){
    if(panel.open)draw();
    return;
  }
  request?.abort();
  request=null;
  flight=undo=null;
  group.hidden=true;
  version=camera.value;
  panel.hidden=!camera.selectedOptions[0]?.dataset.tracking;
  note.textContent='';
  if(!panel.open||panel.hidden)return;
  const current=request=new AbortController(),url=camera.selectedOptions[0].dataset.tracking;
  note.textContent='Reading the pinned flight from this Studio…';
  try{
    const result=await fetch(url,{signal:current.signal,mode:'same-origin',redirect:'error',cache:'no-store'});
    if(!result.ok||Number(result.headers.get('Content-Length'))>byteLimit)throw Error();
    const bytes=await result.arrayBuffer();
    if(current!==request)return;
    const track=readTracking(bytes);
    flight=flightPlan(track);
    frame.max=flight.route.length;frame.value=1;
    point.replaceChildren(new Option('Under the camera',''),
      ...flight.marks.map(({name},i)=>new Option((i+1)+' · '+name,String(i))));
    element('markers').hidden=!flight.marks.length;
    element('origin').textContent='Origin · '+(track.landmark||'Below the first camera position')+
      ' · '+track.anchor.latitude.toFixed(6)+', '+track.anchor.longitude.toFixed(6);
    note.textContent='';
    draw();group.hidden=false;
  }catch{
    if(current!==request)return;
    flight=null;
    note.textContent='Could not load this camera. Check both Library pins, then reopen the flight map. You can still enter the edges by hand.';
  }
}

element('fit').onclick=()=>apply(true);
element('center').onclick=()=>apply(false);
back.onclick=()=>{
  if(!flight||!undo)return;
  for(const [key,value] of Object.entries(undo))fields[key].value=value;
  undo=null;
  note.textContent='Previous edges and tile width restored.';draw();
};
for(const key of ['span','tileRows','tileColumns','west','south','longitude','latitude']){
  fields[key].addEventListener('input',()=>{
    if(!flight)return;
    undo=null;
    note.textContent='';draw();
  });
}
frame.oninput=point.onchange=()=>{if(flight){note.textContent='';draw();}};
camera.addEventListener('change',openFlight);
panel.addEventListener('toggle',openFlight);
openFlight();
