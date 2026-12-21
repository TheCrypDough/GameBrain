import { unpack } from './portable-data.mjs';
import { groundField } from './field.mjs';
import { navigatorView } from './player.mjs';

const root=document.querySelector('.gs-desk');
const by=k=>root.querySelector('[data-'+k+']');
try {
  const {movie,credits}=JSON.parse(new TextDecoder().decode(unpack('camera.json')));
  const scene=movie.geometry;
  for (const key of ['terrain','city','street']) {
    const bytes=unpack(key+'.bin');
    scene[key]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  }
  for (const source of credits) {
    const row=document.createElement('li');
    row.textContent=[source.credit,source.rights].filter(Boolean).join(' · ');
    by('credit').append(row);
  }
  const field=groundField(scene), view=navigatorView(root,scene,field,movie,null);
  const marks=by('marks');
  function choose(i) {
    view.stop(i);
    by('active').textContent=`Stop ${i+1} of ${movie.stops.length}`;
    [...marks.children].forEach((button,index)=>button.setAttribute('aria-pressed',String(i===index)));
  }
  movie.stops.forEach((_,i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.setAttribute('aria-label','Stop '+(i+1));
    button.textContent=i+1;
    button.onclick=()=>choose(i);
    marks.append(button);
  });
  by('map').onclick=e=>{
    const {chosen}=view.map.point(e,movie.stops);
    if(chosen!==undefined)choose(chosen);
  };
  choose(0);
}catch{
  by('status').textContent='Could not load the walkable shot. Check the file and open it in a recent browser.';
}
