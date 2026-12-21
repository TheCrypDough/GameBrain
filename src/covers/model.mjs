export const formats={
  discover:{name:'Discover',width:130,height:81.25},
  wide:{name:'Phone · Wide',width:304,height:171},
  vertical:{name:'Vertical',width:171,height:304},
  square:{name:'Square',width:220,height:220}
};

export function cropWindow(width,height,format){
  if(![width,height].every(n=>Number.isFinite(n)&&n>0)||!Object.hasOwn(formats,format))
    throw Error('Check the picture size and format.');
  const size=formats[format],ratio=(size.width/size.height)/(width/height);
  const w=Math.min(1,ratio),h=Math.min(1,1/ratio);
  return {x:(1-w)/2,y:(1-h)/2,width:w,height:h};
}
export function kept(crop,point){
  if(!point)return null;
  return point.x>=crop.x&&point.x<=crop.x+crop.width&&point.y>=crop.y&&point.y<=crop.y+crop.height;
}
export function shuffle(cards,random=Math.random){
  const copy=[...cards];
  for(let n=copy.length-1;n>0;n--){
    const k=Math.floor(random()*(n+1));
    [copy[n],copy[k]]=[copy[k],copy[n]];
  }
  return copy;
}
export const neat=value=>value.trim().replace(/\s+/gu,' ');
export function validChoices(cards){
  return Array.isArray(cards)&&cards.length>=2&&cards.length<=4&&
    cards.every(c=>typeof c?.title==='string'&&neat(c.title)&&c.title.length<=100)&&
    new Set(cards.map(c=>c.sha256+' '+neat(c.title))).size===cards.length;
}
