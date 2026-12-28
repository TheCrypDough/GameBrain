import {exposures,formats,readClip,maxBytes} from './model.mjs';
import {renderer,surface} from './paint.mjs';

export function layout(clip,width){
  const [w,h]=formats[clip.size];
  const length=clip.poses.length;
  // Cap the atlas on mobile even for scope or portrait drawings.
  const cols=Math.min(length,Math.max(1,Math.round(Math.sqrt(length*h/w))));
  const rows=Math.ceil(length/cols);
  const scale=Math.min(1,width/w,4096/(w*cols),4096/(h*rows),Math.sqrt(15000000/(cols*rows*w*h)));
  const frameWidth=Math.max(1,Math.floor(w*scale));
  const frameHeight=Math.max(1,Math.floor(h*scale));
  const {frames,poses}=exposures(clip);
  return {format:'gamebrain.atlas.v1',image:'action.png',width:cols*frameWidth,height:rows*frameHeight,
    fps:clip.fps,frames,frameWidth,frameHeight,origin:'top-left',
    poses:poses.map(({index,start,hold})=>({index,start,hold,x:(index%cols)*frameWidth,y:Math.floor(index/cols)*frameHeight}))};
}
export function blobOf(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):
    reject(new Error('Could not make this image. Try a smaller size.')),'image/png'));
}
export function download(name,blob){
  const link=document.createElement('a'),href=URL.createObjectURL(blob);
  link.download=name;link.href=href;link.click();
  setTimeout(()=>URL.revokeObjectURL(href),30000);
}
function json(name,value){
  download(name,new Blob([JSON.stringify(value)],{type:'application/json'}));
}
export async function deliver(clip,index,kind,width){
  if(kind==='editable')return json('action.cels.json',clip);
  if(kind==='atlas')return json('action.json',layout(clip,width));
  const draw=renderer();
  if(kind==='still'){
    const canvas=surface(...formats[clip.size]);
    draw(canvas,clip,index);
    return download('pose-'+String(index+1).padStart(2,'0')+'.png',await blobOf(canvas));
  }
  const sheet=layout(clip,width);
  const canvas=surface(sheet.width,sheet.height),ctx=canvas.getContext('2d');
  const cell=surface(sheet.frameWidth,sheet.frameHeight);
  for(const pose of sheet.poses){
    draw(cell,clip,pose.index);
    ctx.drawImage(cell,pose.x,pose.y);
  }
  download(sheet.image,await blobOf(canvas));
}

export async function readFile(file){
  if(file.size>maxBytes)throw new Error('Choose a Cel Studio file under 960 KB.');
  let clip;
  try{clip=JSON.parse(await file.text());}catch{throw new Error('Choose an editable action.cels.json file.');}
  return readClip(clip);
}
