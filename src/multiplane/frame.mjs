import {renderer,surface} from '../cels/paint.mjs';
import {formats} from '../cels/model.mjs';
import {artSize,paintArt} from './plates.mjs';
import {loadPlate} from './image.mjs';
import {gates,projection,sample,drawingAt,ordered} from './model.mjs';

function raster(cel,channel,pose,draw,canvas){
  const hidden=new Set(channel==='figure'?['back']:channel==='back'?['ink','paint']:[]);
  draw(canvas,{...cel,transparent:true},pose,{hidden});
}

export function monitor(){
  const draw=renderer(),stock=new Map(),exposed=new Map();
  let actor;
  // The same raster is used in the editor, camera preview, film and game.
  function picture(layer,clip,frame,rate,pose,used,walk){
    const source=layer.source;
    if(source.kind==='image'){
      if(!clip?.image)throw new Error('Open the pinned image before previewing.');
      return {image:clip.image,mirror:walk?.sign<0};
    }
    if(source.kind==='art'){
      if(source.art==='walker'){
        actor??=surface(...artSize('walker'));
        if(walk){
          const phase=walk.moving?walk.travel/walk.stride:walk.elapsed/rate*.5;
          paintArt(actor,'walker',phase,walk.moving);
          return {image:actor,mirror:walk.sign<0};
        }
        const next=sample(layer.keys,frame+1);
        const travel=next.x-pose.x||pose.x-sample(layer.keys,Math.max(0,frame-1)).x;
        const stride=layer.depth*.72*(pose.scale/100)*272/384;
        const phase=travel?Math.abs(pose.x-layer.keys[0].x)/stride:frame/rate*.5;
        paintArt(actor,'walker',phase,Math.abs(travel)>.01);
        return {image:actor,mirror:travel<0};
      }
      if(!stock.has(source.art)){
        const sheet=surface(...artSize(source.art));
        paintArt(sheet,source.art);
        stock.set(source.art,sheet);
      }
      return {image:stock.get(source.art)};
    }
    if(!clip)throw new Error('Open the original drawing version before previewing.');
    const poseIndex=drawingAt(source,clip,frame+(walk?.moving?walk.elapsed:0),rate);
    if(poseIndex<0)return;
    if(clip.pictures)return {image:clip.pictures[clip.slots[poseIndex]],mirror:walk?.sign<0};
    const key=source.cel+'-'+source.channel;
    used.add(key);
    const current=exposed.get(key)??{image:surface(...formats[clip.size])};
    if(current.pose!==poseIndex){
      raster(clip,source.channel,poseIndex,draw,current.image);
      current.pose=poseIndex;
      exposed.set(key,current);
    }
    return {image:current.image,mirror:walk?.sign<0};
  }
  return function paint(canvas,shot,drawings,frame,override,play){
    const camera=override??sample(shot.camera,frame);
    const {width:w,height:h}=canvas;
    const ctx=canvas.getContext('2d'),used=new Set();
    ctx.fillStyle=shot.paper;
    ctx.fillRect(0,0,w,h);
    const boxes=[];
    for(const {layer,index} of ordered(shot)){
      if(!layer.visible)continue;
      const pose=sample(layer.keys,frame);
      const walk=play?.actor===index?play:null;
      if(walk)pose.x+=walk.dx;
      const clip=drawings[layer.source.kind==='image'?'picture-'+layer.source.version:layer.source.cel];
      const layerArt=picture(layer,clip,frame,shot.fps,pose,used,walk);
      if(!layerArt)continue;
      const {image,mirror}=layerArt;
      const view=projection(camera,layer,pose,w,h),height=view.width*image.height/image.width;
      ctx.save();
      ctx.translate(view.x,view.y);
      ctx.rotate(view.angle);
      if(mirror)ctx.scale(-1,1);
      ctx.globalAlpha=view.opacity;
      if(view.blur>.18)ctx.filter='blur('+view.blur.toFixed(2)+'px)';
      ctx.drawImage(image,-view.width/2,-height/2,view.width,height);
      ctx.restore();
      boxes[index]={...view,height};
    }
    for(const key of exposed.keys())if(!used.has(key))exposed.delete(key);
    return boxes;
  };
}

export function setup({shot,drawings}){
  const canvas=surface(...gates[shot.size]),paint=monitor();
  const render=frame=>{paint(canvas,shot,drawings,frame);return canvas;};
  render.loadImage=async(url,version)=>{drawings['picture-'+version]={image:await loadPlate(url)};};
  return render;
}
