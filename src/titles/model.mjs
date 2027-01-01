export const width=1280,height=720;
export const themes={ember:'Ember',tide:'Night tide',paper:'Paper',pulse:'Signal'};
export const alignments={left:'Left',center:'Center',right:'Right'};
export const genres={scroll:'Platformer',stealth:'Stealth',shooter:'First person',quest:'RPG quest',life:'Household',voxel:'Voxel island'};
export const fields={title:72,series:36,line:96,credit:480,help:340};
export const first={theme:'ember',align:'center',x:50,y:50,zoom:100,strength:60,image:null,
  kind:'card',target:null,title:'',line:'',series:'',credit:'',help:''};
export const uid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const exact=new RegExp('^'+uid+'$','u');
export const uuid=id=>typeof id==='string'&&exact.test(id);
const range=(v,lo=0,hi=100)=>Number.isInteger(v)&&v>=lo&&v<=hi;
export function readDesign(input){
  if(!input||typeof input.theme!=='string'||typeof input.align!=='string'||
    !Object.hasOwn(themes,input.theme)||!Object.hasOwn(alignments,input.align)||
    !['game','film','card'].includes(input.kind)||!range(input.x)||!range(input.y)||
    !range(input.zoom,100,220)||!range(input.strength,20,95)||
    input.image!==null&&!uuid(input.image)||(input.kind==='card'?input.target!==null:!uuid(input.target)))return null;
  const design=Object.fromEntries(Object.keys(first).map(k=>[k,input[k]]));
  for(const [key,limit] of Object.entries(fields)){
    const value=design[key];
    if(typeof value!=='string'||value.length>limit||!value.isWellFormed()||
      /[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(value))return null;
    design[key]=value.trim();
  }
  if(input.kind!=='game')design.help='';
  return design.title?design:null;
}
