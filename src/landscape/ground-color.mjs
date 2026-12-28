import {habitat} from './surfaces.mjs';

// Portable base color for lighting in another editor. The Studio shader adds
// light, atmospheric scattering, moving shadows and sub-grid surface details.
const clamp=value=>Math.min(1,Math.max(0,value));
const frac=v=>v-Math.floor(v);
const mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
function smooth(a,b,n){
  const t=clamp((n-a)/(b-a));
  return t*t*(3-2*t);
}
function hash(x,y){
  const a=frac(x*.1031),b=frac(y*.11369),c=frac(x*.13787);
  const k=a*(b+19.19)+b*(c+19.19)+c*(a+19.19);
  return frac((a+b+2*k)*(c+k));
}
function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z);
  const u=smooth(0,1,frac(x)),v=smooth(0,1,frac(z));
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
const snow=[.97,.985,1];
function classic(x,y,z,steep){
  const d=.47+.21*Math.sin(x*.132+Math.cos(z*.22))+.14*Math.cos(z*.27)+.11*Math.sin(.68*x+.8*z);
  const rock=blend([.31,.34,.48],[.72,.59,.48],d);
  const moss=blend([.16,.47,.39],[.86,.84,.33],d);
  const coast=blend([1,.84,.55],moss,smooth(1,6.8,y+d*1.4));
  const land=blend(coast,rock,smooth(.11,.37,steep+.06*d));
  return blend(land,[.98,.98,1],smooth(62,83,y+d*20-steep*26));
}
export function groundColor(surface,plan){
  const entry=habitat[surface];
  const seed=plan.profile.seed%997;
  const paints=entry?.slice(0,5).map(hex=>hex.match(/../g).map(v=>parseInt(v,16)/255));
  return (east,up,south,ny,nz)=>{
    const height=up-plan.water,steep=1-ny;
    if(!entry)return classic(east,height,south,steep);
    const x=east+seed,z=south-.56*seed;
    const broad=noise(x*.043,z*.043);
    const dapple=noise(x*.119+broad*2.1,z*.119-broad*2.1);
    const grain=noise(x*.235+up*.07,z*.235+up*.07);
    const growth=smooth(.18,.89,broad*.57+dapple*.34+grain*.09+nz*.11);
    const exposed=smooth(.054,.25,steep+.12*(dapple-.5)+.14*(grain-.5));
    const greens=blend(paints[1],paints[2],growth);
    const rock=blend(paints[3],paints[4],.34*dapple+.66*grain);
    const coast=blend(paints[0],greens,smooth(.66,5.2,height+grain*1.5-1));
    const land=blend(coast,rock,exposed);
    const high=height+dapple*8+grain*7-steep*34;
    return blend(land,snow,smooth(entry[9]-2,entry[9]+7,high));
  };
}
