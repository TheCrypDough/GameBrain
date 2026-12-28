import {questSet} from '../quest/set.mjs';
import {islandSet} from '../voxel/set.mjs';
import {household} from '../life/home.mjs';
import {sculpt} from './sculpt.mjs';
import {levelKind} from './kinds.mjs';
import {architecture} from '../range/architecture.mjs';
import {skies} from '../range/palette.mjs';
import {metres,beaconAt,radius} from '../range/physics.mjs';
import {columns,height,cell,center} from './tile-grid.mjs';

const cyan='#64eeec',green='#68f1ae',gold='#ffbb4b',ink='#10344b',cream='#ffe5b7';
function range(add,w,d,live){
  const p=skies[d.theme];
  architecture(w,p,(color,x,z,y,width,depth,h,light)=>{
    add(y<.01?'Deck':y<.5?'Low barriers':'Walls','block',color,x,z,y,width,depth,h,light);
  });
  for(const b of w.beacons){
    const v=beaconAt({tick:0,data:d},b);
    add('Beacon mounts','drum',p.dark,b.x,b.y,.028,.56,.56,.056);
    if(!live)add('Beacon lights','ball',p.flash,v.x,v.y,v.z,radius*2,radius*2,radius*2,true);
  }
}
function patrol(add,w,d){
  const [floor,wall,trim]=({
    Harbor:['#195267','#1e475b','#3fa2b1'],Ember:['#713934','#913523','#ef9153'],Orchid:['#40326f','#552984','#bf9bff']
  })[d.theme];
  add('Floor','block',floor,12,7,-.09,24,14,.18);
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const kind=w.map[y][x],u=x+.5,v=y+.5;
    if(kind==='#'){
      add('Crates','block',wall,u,v,.53,.985,.985,1.06);
      add('Crate trim','block',trim,u,v,1.03,.992,.992,.07);
      for(const i of [-.39,.39])add('Crate trim','block',trim,u+i,v,.51,.07,.993,.96);
      add('Crate labels','block',gold,u,v,.86,.23,1,.07);
    }else if(kind==='~'){
      for(let i=0;i<8;i++){
        const n=cell(x,y)+i*139,h=.25+n%7*.041;
        add('Cover','peak',i%2?'#4bad85':'#327d65',x+.15+n%4*.215,y+.21+n%9*.072,h/2,.22,.22,h);
      }
    }else if(kind==='*'){
      add('Keys','drum',gold,u,v,.53,.35,.35,.33,true);
      add('Keys','ball',cream,u,v,.73,.14,.14,.14,true);
    }else if(kind==='F'){
      add('Checkpoint','drum',cream,u,v,.47,.032,.032,.94);
      add('Checkpoint','block',cyan,u+.15,v,.82,.31,.023,.22,true);
    }
  }
  for(const [i,[start,end]] of w.patrols.entries()){
    const from=center(start),to=center(end);
    const tint=i?'#de98ff':'#ffa465';
    add('Patrol marks','drum',tint,from.x,from.y,.015,.6,.6,.03,true);
    add('Patrol marks','drum',tint,to.x,to.y,.015,.6,.6,.03,true);
  }
}
function markers(add,w){
  const start=center(w.start??w.points['@']),gate=center(w.gate??w.points.G);
  add('Start','drum',cyan,start.x,start.y,.01,.56,.56,.02,true);
  add('Exit','drum',ink,gate.x,gate.y,.02,.93,.93,.04);
  for(const i of [-.39,.39])add('Exit','block',green,gate.x+i,gate.y,.51,.06,.08,1,true);
  add('Exit','block',green,gate.x,gate.y,1,.84,.08,.05,true);
}
function scroll(add,w,d){
  const [ground,top]=({Apricot:['#a75537','#ffbf63'],Rainforest:['#215369','#53be8f'],Moonrise:['#4c467c','#aa95ec']})[d.theme];
  for(let y=0;y<w.map.length;y++)for(let x=0;x<w.map[y].length;x++){
    const u=x+.5,v=13-y,kind=w.map[y][x];
    if(kind==='#'){
      add('Stone','block',ground,u,0,v+.5,.994,1.7,.995);
      if(w.map[y-1]?.[x]!=='#')add('Tops','block',top,u,0,v+.9,1,1.76,.2);
    }else if(kind==='='||kind==='~'){
      add(kind==='~'?'Ferries':'Ledges','block',kind==='~'?cyan:top,u,0,v+.89,kind==='~'?1.8:1,1.5,.22);
    }else if(kind==='*')add('Sparks','ball',gold,u,0,v+.5,.41,.41,.41,true);
    else if(kind==='!')add('Spikes','peak','#ff6677',u,0,v+.34,.89,.89,.68);
    else if(kind==='+')add('Springs','drum',green,u,0,v+.21,.75,.75,.42);
    else if(kind==='F'){
      add('Flags','drum',cream,u,0,v+.5,.052,.052,1);
      add('Flags','block',cyan,u+.2,0,v+.86,.4,.02,.29);
    }
  }
  for(const [name,at,color] of [['Start',w.start,cyan],['Exit',w.gate,green]]){
    add(name,'block',color,at.x+.5,0,13.5-at.y,.5,.5,.96,true);
  }
}
export function scenery({data,genre},{live=false}={}){
  const world=levelKind(genre).layout(data);
  if(genre==='quest')return questSet(world);
  if(genre==='voxel')return islandSet(world);
  if(genre==='life'){
    const model=sculpt(1,0,0);
    household(model.add,data);
    const {bytes,height:cm,floor}=model.finish();
    return {bytes,placement:{x:0,y:floor+3,z:0,height:cm}};
  }
  if(genre==='scroll'){
    const model=sculpt(1,32,0);
    scroll(model.add,world,data);
    const {bytes,height:cm}=model.finish();
    return {bytes,placement:{x:0,y:0,z:-250,height:Math.max(8,Math.round(cm*.13))}};
  }
  const model=sculpt(metres,columns/2,height/2);
  if(genre==='shooter')range(model.add,world,data,live);
  else patrol(model.add,world,data);
  markers(model.add,world);
  const {bytes,height:cm,floor}=model.finish(),place=stageMark(world);
  const placement=place?{...place,height:cm,y:floor+1}:{x:0,y:0,z:-250,height:Math.max(8,Math.round(cm*.13))};
  return {bytes,placement};
}

// Find a free acting mark with three clear tiles between actor and camera.
// If none fits, begin with a scale model behind the cast instead.
function stageMark(world){
  const offsets=[0,-1,1,-2,2,-3,3];
  for(const dx of offsets)for(const dz of offsets){
    const x=11+dx,z=6+dz;
    if(z<5)continue;
    if([0,1,2,3].every(n=>world.map[z+n][x]==='.'&&
      !Object.values(world.points??{}).includes(cell(x,z+n))&&cell(x,z+n)!==world.gate)){
      return {x:Math.round((12-x-.5)*metres*100),z:Math.round((7-z-.5)*metres*100)};
    }
  }
}
