import {Volume} from '../blocks/volume.mjs';
import {ink,noise,palette} from '../blocks/palette.mjs';

export const options={
  seed:['Landscape',[17,31,47,71,89,113,151,239]],
  biome:['Season',['Valley','Orchard','Volcanic','Snow']],
  relief:['Relief',['Low hills','Terraces','High peaks']],
  canopy:['Grove',['Sparse','Scattered','Dense']],
  paving:['Trail',['Limestone','Cedar','Slate']],
  masonry:['Archways',['Copper','Ice','Sandstone']],
  horizon:['View distance',['Near','Far','Whole island']],
  budget:['Chunks per frame',[1,2,4]],
  rise:['Jump height',[1,2,3]],
  drop:['Safe drop',[1,2,4]]
};
export const initial={
  genre:'voxel',title:'New island',seed:17,biome:'Valley',relief:'Terraces',canopy:'Scattered',
  paving:'Limestone',masonry:'Copper',horizon:'Far',budget:2,rise:2,drop:2,edits:[]
};
export const side=48,height=24,sea=4,maxEdits=224;
export const stations=[
  [24,39,'Camp'],[8,29,'West light'],[12,10,'North light'],[35,9,'East light'],[39,26,'Gate']
];
export const tools=['grass','leaf','moss','bark','cedar','oak','lime','stone','steel','iron','clay',
  'brick','sand','chalk','lamp','glass','petal','coral','jade','brass'];
export const water=ink.denim;
export const index=(x,y,z)=>x+side*(y+height*z);
export const spot=i=>[i%side,Math.floor(i/side)%height,Math.floor(i/(side*height))];

export function shelter(x,z){
  return stations.findIndex(([xx,zz])=>Math.abs(xx-x)<=1&&Math.abs(zz-z)<=1);
}
export function editable(i){
  if(!Number.isInteger(i)||i<0||i>=side*height*side)return false;
  const [x,y,z]=spot(i);
  return y>0&&shelter(x,z)<0;
}
export function readLevel(data){
  if(!data||data.genre!=='voxel'||Object.keys(data).length!==Object.keys(initial).length||
    Object.keys(initial).some(key=>!Object.hasOwn(data,key)))throw new Error('Choose a complete island.');
  const {title,edits}=data;
  if(typeof title!=='string'||!title.trim()||title.length>80||!title.isWellFormed()||/\p{Cc}/u.test(title))
    throw new Error('Name the island on one line, up to 80 characters.');
  const out={genre:'voxel',title:title.trim()};
  for(const [key,[label,list]] of Object.entries(options)){
    if(!list.includes(data[key]))throw new Error('Check '+label.toLowerCase()+'.');
    out[key]=data[key];
  }
  if(!Array.isArray(edits)||edits.length>maxEdits)throw new Error('Keep up to '+maxEdits+' changed blocks.');
  let prev=-1;
  out.edits=[];
  for(const row of edits){
    if(!Array.isArray(row)||row.length!==2||!editable(row[0])||row[0]<=prev||
      !Number.isInteger(row[1])||row[1]<0||row[1]>=palette.length||row[1]===water)
      throw new Error('Check each block position and material.');
    prev=row[0];out.edits.push([prev,row[1]]);
  }
  return out;
}

export function pack(data){
  const {title,...level}=readLevel(data);
  return {format:'gamebrain.island',version:1,level};
}
export function unpack(raw,title='New island'){
  if(!raw||raw.format!=='gamebrain.island'||raw.version!==1||Object.keys(raw).length!==3||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain island JSON file.');
  return readLevel({...raw.level,title});
}

// Island v1. Preserve the generator and the absolute block overrides as one
// version. A change of seed may reveal old edits but never relocates them.
const seasons={
  Valley:['grass','moss','pine','leaf','leaflet','sand'],
  Orchard:['leaflet','grass','brick','coral','petal','lime'],
  Volcanic:['slate','steel','brick','brass','marigold','clay'],
  Snow:['chalk','lime','steel','jade','chalk','stone']
};
export function ground(x,z,d){
  // A meandering inlet runs under two raised crossings.
  const river=Math.abs(x-23-3*Math.sin((z+d.seed)/6));
  const edge=Math.min(x,z,side-1-x,side-1-z);
  const tier=1+options.relief[1].indexOf(d.relief);
  const roll=Math.sin((x+d.seed)/6)+Math.cos((z-d.seed)/5)+Math.cos((x-z+d.seed)/3)*.6;
  const slope=Math.min(roll*tier*.78+6.75+tier*.8,2+edge*1.6,2+river*1.15);
  return Math.max(1,Math.floor(slope+.000001));
}
function trail(x,z){
  let nearest=Infinity,deck=0;
  for(let i=0;i<stations.length;i++){
    const [a,b]=stations[i],[u,v]=stations[(i+1)%stations.length];
    const dx=u-a,dz=v-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
    const distance=(x-a-t*dx)**2+(z-b-t*dz)**2;
    if(distance<nearest){
      nearest=distance;
      deck=6+Math.round((39-(b+t*dz))/10);
    }
  }
  return {distance:Math.sqrt(nearest),deck};
}

function generate(w,d){
  const [grass,rock,low,mid,high,bank]=seasons[d.biome].map(key=>ink[key]);
  const path={Limestone:ink.lime,Cedar:ink.cedar,Slate:ink.slate}[d.paving];
  const post={Copper:ink.brick,Ice:ink.glass,Sandstone:ink.sand}[d.masonry];
  const trees=[],density={Sparse:.015,Scattered:.044,Dense:.086}[d.canopy];
  for(let z=0;z<side;z++)for(let x=0;x<side;x++){
    const {distance,deck}=trail(x,z),h=ground(x,z,d);
    const track=distance<=1.6,bridge=track&&h<=sea+1;
    const top=bridge?h:track?deck:distance<3&&h>deck?deck:h;
    const n=noise(x,d.seed,z);
    const turf=top<=sea+1?bank:top>=12?ink.chalk:n<.14?rock:grass;
    for(let y=0;y<Math.max(top,sea);y++)
      w.data[w.index(x,y,z)]=y>=top?water:y===top-1?(track&&!bridge?path:turf):y>=top-2?ink.clay:ink.stone;
    if(bridge){
      if((x+z)%4===0)for(let y=sea;y<deck;y++)w.set(x,y,z,ink.bark);
      w.set(x,deck-1,z,ink.oak);
    }
    if(track&&n<.12)w.set(x,deck-1,z,ink.sand);
    if(distance>3.7&&top>sea+1&&n<density)trees.push([x,z,top]);
  }
  for(const [x,z,y] of trees){
    const h=2+Math.floor(noise(z,d.seed,x)*3);
    for(let j=0;j<h;j++)w.set(x,y+j,z,ink.bark);
    for(let k=0;k<3;k++)for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      if(Math.abs(a)+Math.abs(b)>2-k)continue;
      if(!w.get(x+a,y+h+k,z+b))w.set(x+a,y+h+k,z+b,[low,mid,high][k]);
    }
  }
  // Clear a landing pad around every light. The exit is a walkable arch.
  const points=stations.map(([x,z,label],i)=>{
    const y=trail(x,z).deck;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
      for(let k=y-1;k<height;k++)w.set(x+a,k,z+b,k===y-1?(a||b?path:ink.lamp):0);
    }
    if(i===4){
      for(const a of [-1,1])for(let k=0;k<4;k++)w.set(x+a,y+k,z,k===3?ink.lamp:post);
      w.set(x,y+3,z,post);
    }else if(i){
      w.set(x-1,y,z-1,post);w.set(x+1,y,z-1,post);
    }
    return {x,y,z,label};
  });
  return points;
}

export function layout(data){
  const rules=readLevel(data),volume=new Volume(side,height,side);
  const points=generate(volume,rules),base=volume.data.slice();
  for(const [i,value] of rules.edits)volume.put(i,value);
  volume.all();
  return {volume,base,points,rules};
}
export function change(world,i,value){
  if(!editable(i))throw new Error('Keep the foundation, camp, lights and exit clear.');
  const {volume,base,rules}=world;
  const map=new Map(rules.edits);
  if(value===null||value===base[i])map.delete(i);
  else map.set(i,value);
  rules.edits=readLevel({...rules,edits:[...map].sort(([a],[b])=>a-b)}).edits;
  volume.put(i,map.get(i)??base[i]);
  return rules.edits;
}
