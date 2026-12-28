import {viewer} from './viewer.mjs';
import {angles,directions,planAtlas} from './atlas.mjs';

function ink(pen,size,look){
  if(look==='lit')return;
  const image=pen.getImageData(0,0,size,size),p=image.data;
  const original=p.slice();
  for(let i=0;i<p.length;i+=4){
    const near=delta=>original[i+delta+3]>104;
    if(original[i+3]<=104){
      if(near(-4)||near(4)||near(-size*4)||near(size*4)){
        p[i]=23;p[i+1]=23;p[i+2]=39;p[i+3]=255;
      }else p[i+3]=0;
      continue;
    }
    if(look==='outline')continue;
    const step=look==='pixel'?51:31;
    for(let j=0;j<3;j++)p[i+j]=Math.round(p[i+j]/step)*step;
    p[i+3]=255;
  }
  pen.putImageData(image,0,0);
}

export function painter(figure){
  const layer=document.createElement('canvas'),stage=viewer(layer);
  stage.build({...figure,travel:false});
  const cell=document.createElement('canvas');
  const pen=cell.getContext('2d',{willReadFrequently:true});
  let last;
  function draw(plan,row,index){
    const {options,states}=plan,pose=states[row];
    const data={...figure,motion:pose.motion,travel:false};
    if(last!==pose.motion){stage.retime(data);last=pose.motion;}
    const size=options.look==='pixel'?64:options.size;
    if(cell.width!==size){cell.width=size;cell.height=size;}
    const time=pose.seconds*index/(pose.loop?8:7);
    stage.draw(data,{time,yaw:directions[pose.direction][1],pitch:angles[options.pitch][1],
      zoom:1,sprite:plan,guides:false},{w:size,h:size},true);
    pen.clearRect(0,0,size,size);
    pen.drawImage(layer,0,0);
    ink(pen,size,options.look);
    return cell;
  }
  return {draw,close:stage.close};
}

export function sheetCanvas(plan){
  const canvas=document.createElement('canvas');
  canvas.width=plan.width;canvas.height=plan.height;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  function place(source,row,i){
    ctx.drawImage(source,i*plan.cell,row*plan.cell,plan.cell,plan.cell);
  }
  return {canvas,place};
}

// Installed code and a validated saved take only. The isolated host
// regenerates all PNGs before retaining them in the private Library.
export function setup({figure,options}){
  const plan=planAtlas(figure,options);
  const {canvas,place}=sheetCanvas(plan);
  const actor=painter(figure);
  return ()=>{
    try{
      for(let row=0;row<plan.rows;row++)for(let i=0;i<8;i++)place(actor.draw(plan,row,i),row,i);
      return canvas;
    }finally{actor.close();}
  };
}
