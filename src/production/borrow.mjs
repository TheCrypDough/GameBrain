import {landFields} from '../landscape/plan.mjs';
import {readSurface,surfaces} from '../landscape/surfaces.mjs';
import {levelKind} from '../levels/kinds.mjs';
import {exposures,maxFrames} from '../cels/model.mjs';
import {lights,marks,sizes,moves,focusModes,heights,lenses,formats} from '../figure/stage.mjs';

// Choices contain one named editor setting. Never transfer creative text,
// asset references, partner identities, camera tracks, poses or raw input.
export function offers(kind,a,b){
  const options=[];
  function add(key,label,was,now,describe=String,index){
    if(was===now||was===undefined||now===undefined)return;
    const from=describe(was),to=describe(now);
    if(from===undefined||to===undefined)return;
    options.push({id:index===undefined?key:key+'-'+index,key,label,index,was,now,from,to});
  }
  if(kind==='landscape'){
    add('surface','Ground and canopy',readSurface(a),readSurface(b),k=>surfaces[k]);
    for(const [key,[label,options]] of Object.entries(landFields)){
      add(key,label,a.land[key],b.land[key],value=>options?options[value]:String(value));
    }
  }else if(kind==='level'){
    if(a.genre!==b.genre)return [];
    for(const [key,[label,values]] of Object.entries(levelKind(a.genre).options)){
      if(values.includes(a.data[key])&&values.includes(b.data[key]))add(key,label,a.data[key],b.data[key]);
    }
  }else if(kind==='drawing'){
    add('fps','Speed',a.fps,b.fps,n=>n+' fps');
    add('transparent','Background',a.transparent,b.transparent,v=>v?'Transparent':'Solid');
    if(!a.transparent&&!b.transparent)add('paper','Paper',a.paper,b.paper);
    const {frames}=exposures(b);
    b.poses.forEach((pose,i)=>{
      const hold=a.poses[i]?.hold;
      if(hold&&frames+hold-pose.hold<=maxFrames)
        add('hold','Drawing '+(i+1),hold,pose.hold,n=>n+(n===1?' frame':' frames'),i);
    });
  }else if(kind==='scene'){
    add('light','Light',a.light,b.light,k=>lights[k]);
    add('marks','Staging',a.marks,b.marks,k=>marks[k]);
    add('gap','Distance',a.gap,b.gap,n=>n+' cm');
    add('format','Frame',a.format,b.format,k=>formats[k][0]);
    for(const [i,shot] of b.shots.entries()){
      const other=a.shots[i];
      // An imported camera overrides the normal lens and movement controls.
      if(!other||shot.track||other.track)continue;
      const choices={size:['framing',sizes],height:['angle',heights],lens:['lens',lenses],move:['motion',moves]};
      if(!shot.pull&&!other.pull&&b.set!=='key')choices.focus=['focus',focusModes];
      for(const [key,[label,values]] of Object.entries(choices))
        add(key,'Shot '+(i+1)+' · '+label,other[key],shot[key],k=>values[k],i);
    }
  }
  return options;
}


export function borrowNotice(back,e){
  const t=back.trial;
  if(!t)return '';
  return `<div data-try-change="${e(JSON.stringify({key:t.key,index:t.index,value:t.was}))}">
    <strong>${e(t.label)}</strong> · ${e(t.to)} → ${e(t.from)}
    <span>Preview from Before</span>
    <a href="${e(t.link)}">Back to comparison</a>
  </div>`;
}
