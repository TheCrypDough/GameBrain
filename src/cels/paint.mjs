import {formats} from './model.mjs';

export function surface(w,h){
  const el=document.createElement('canvas');
  el.width=w;el.height=h;
  return el;
}

function stroke(ctx,{tool,color,width,xy},w,h){
  const x=i=>xy[i]*w/10000,y=i=>xy[i]*h/10000;
  const x0=x(0),y0=y(1),last=xy.length-2;
  const dx=x(last)-x0,dy=y(last+1)-y0;
  ctx.globalCompositeOperation=tool==='eraser'?'destination-out':'source-over';
  ctx.fillStyle=ctx.strokeStyle=color;
  ctx.lineWidth=Math.max(.25,width*Math.min(w,h)/720);
  ctx.beginPath();
  if(tool==='box'||tool==='fillBox')ctx.rect(x0,y0,dx,dy);
  else if(tool==='oval'||tool==='fillOval')ctx.ellipse(x0+dx/2,y0+dy/2,Math.abs(dx)/2,Math.abs(dy)/2,0,0,2*Math.PI);
  else if(last===0||last===2&&!dx&&!dy){
    ctx.arc(x0,y0,ctx.lineWidth/2,0,Math.PI*2);
    ctx.fill();
    return;
  }else{
    ctx.moveTo(x0,y0);
    for(let i=2;i<last;i+=2){
      ctx.quadraticCurveTo(x(i),y(i+1),(x(i)+x(i+2))/2,(y(i+1)+y(i+3))/2);
    }
    ctx.lineTo(x(last),y(last+1));
  }
  if(tool.startsWith('fill'))ctx.fill();
  else ctx.stroke();
}

// Each drawing layer gets its own eraser. Ghosts, local tracing and guides
// exist only in the monitor, never in exported pixels.
export function renderer(){
  const overlay=surface(1,1),g=overlay.getContext('2d');
  return function draw(canvas,clip,index,view={}){
    const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
    if(overlay.width!==w||overlay.height!==h){overlay.width=w;overlay.height=h;}
    ctx.clearRect(0,0,w,h);
    if(!clip.transparent||view.paper){
      ctx.fillStyle=clip.paper;ctx.fillRect(0,0,w,h);
    }
    function layer(marks,tint){
      if(!marks.length)return;
      g.clearRect(0,0,w,h);
      g.lineCap=g.lineJoin='round';
      for(const mark of marks)stroke(g,mark,w,h);
      if(tint){
        g.globalCompositeOperation='source-in';
        g.fillStyle=tint;g.fillRect(0,0,w,h);
      }
      ctx.globalAlpha=tint ? .3 : 1;
      ctx.drawImage(overlay,0,0);
      ctx.globalAlpha=1;
    }
    const visible=name=>!view.hidden?.has(name);
    if(visible('back'))layer(clip.back);
    if(view.reference){
      const img=view.reference,r=Math.min(w/img.width,h/img.height);
      ctx.globalAlpha=.38;
      ctx.drawImage(img,(w-img.width*r)/2,(h-img.height*r)/2,img.width*r,img.height*r);
      ctx.globalAlpha=1;
    }
    const pose=(i,tint)=>{
      const p=clip.poses[i];
      if(!p)return;
      if(visible('paint'))layer(p.paint,tint);
      if(visible('ink'))layer(p.ink,tint);
    };
    if(view.ghost){pose(index-1,'#cb2464');pose(index+1,'#00859f');}
    pose(index);
    if(view.guides){
      ctx.save();
      ctx.lineWidth=Math.max(1,w/930);
      ctx.strokeStyle='#56708a99';
      ctx.strokeRect(.05*w,.05*h,w*.9,h*.9);
      ctx.setLineDash([w/190,w/180]);
      ctx.beginPath();
      for(const n of [1,2]){
        ctx.moveTo(n*w/3,0);ctx.lineTo(n*w/3,h);
        ctx.moveTo(0,n*h/3);ctx.lineTo(w,n*h/3);
      }
      ctx.stroke();ctx.restore();
    }
  };
}

export function setSize(canvas,size,limit=Infinity){
  const [w,h]=formats[size];
  const scale=Math.min(1,limit/Math.max(w,h));
  const width=Math.round(w*scale),height=Math.round(h*scale);
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
}
