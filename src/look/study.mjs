// A small, deterministic material and value chart. No reference download,
// model, project file or GPU is required to compare the same light across looks.
export function lightStudy(canvas,width=960){
  const h=canvas.height=Math.round(width*9/16);
  canvas.width=width;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const W=960,H=540;
  ctx.scale(width/W,h/H);
  function ramp(gradient,colors){
    colors.forEach((c,i)=>gradient.addColorStop(i/(colors.length-1),c));
    return gradient;
  }
  const vertical=(top,bottom,...colors)=>ramp(ctx.createLinearGradient(0,top,0,bottom),colors);
  const horizontal=(left,right,...colors)=>ramp(ctx.createLinearGradient(left,0,right,0),colors);
  function rect(x,y,w,h,color){
    ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
  }
  function oval(x,y,a,b,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,a,b,0,0,2*Math.PI);ctx.fill();
  }
  function shape(color,points){
    ctx.fillStyle=color;ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }
  rect(0,0,W,H,vertical(0,356,'#215778','#86b7bf','#fde0b4'));
  const sun=ramp(ctx.createRadialGradient(679,167,70,679,167,280),['#ffecadce','#ffe39738','#ffcf8200']);
  rect(0,0,W,H,sun);
  oval(679,167,84,84,'#fff8d8');
  for(let n=0;n<4;n++){
    const horizon=[];
    for(let x=0;x<=W;x+=3){
      const t=x+n*243;
      const y=218+n*30+40*Math.sin(x*.007+1.3)+24*Math.sin(t*.021)+9*Math.sin(t*.046)+3*Math.sin(t*.15)+1.8*Math.sin(t*.43);
      horizon.push([x,y]);
    }
    shape(vertical(196,396,['#7d9096','#5b727e','#395767','#182f42'][n],'#ffa97d'),[...horizon,[W,H],[0,H]]);
  }
  rect(0,347,W,H-347,vertical(347,H,'#faa473','#bd735a','#564453','#272d42'));
  // A cut arch tests dark edges against the brightest values.
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(W,0);ctx.lineTo(W,348);ctx.lineTo(822,348);
  ctx.arc(534,304,288,0,Math.PI,true);ctx.lineTo(246,348);ctx.lineTo(0,348);ctx.closePath();
  ctx.fillStyle=horizontal(100,880,'#0c2437','#50606b','#131a30');ctx.fill();
  ctx.beginPath();ctx.arc(534,304,285,Math.PI,Math.PI*2);
  ctx.strokeStyle=horizontal(245,819,'#ffbd79','#bc7350','#2e3748');ctx.lineWidth=6;ctx.stroke();
  for(let i=0;i<3;i++){
    const x=70*i-10;
    rect(x,0,52,362,vertical(0,360,'#242e3a','#3f5762','#172834'));
    rect(x+52,0,12,362,vertical(0,360,'#754a43','#e89564','#ae5b41'));
  }
  shape('#252c40a8',[[0,350],[213,350],[55,540],[0,540]]);
  shape('#ffd6985e',[[640,348],[789,348],[582,540],[210,540]]);
  function platform(x,y,r,drop,colors){
    const depth=r*.184;
    const side=horizontal(x-r,x+r,...colors);
    oval(x,y+drop,r,depth,side);rect(x-r,y,r*2,drop,side);
    oval(x,y,r,depth,horizontal(x-r,x+r,'#799698','#f0bf8e','#ffdb99'));
    oval(x-r*.27,y-1,r*.7,depth*.65,'#16162fc0');
  }
  function material(x,y,r,base,gloss,metal){
    const box=ctx.getTransform();
    const d=box.a;
    const left=Math.floor((x-r)*d),top=Math.floor((y-r)*d);
    const w=Math.ceil((x+r)*d)-left,h=Math.ceil((y+r)*d)-top;
    const pixels=ctx.getImageData(left,top,w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const nx=((i+left+.5)/d-x)/r,ny=(y-(j+top+.5)/d)/r,rad=1-nx*nx-ny*ny;
      if(rad<=0)continue;
      const nz=Math.sqrt(rad);
      const key=nx*.782+ny*.607+nz*.14;
      const lit=Math.max(0,key),bounce=Math.max(0,-ny-.24);
      const spec=Math.pow(Math.max(0,nx*.518+ny*.402+nz*.754),gloss);
      const rim=Math.pow(1-nz,2.2);
      const u=2*nz*nx,v=2*nz*ny;
      const reflection=v>.03?Math.max(.25,1-.65*v):v>-.04?.06:.18+.25*Math.abs(v);
      const strip=metal && (u<-.63 || u>.35&&u<.43) && v>-.08 && v<.8;
      for(let c=0;c<3;c++){
        const fill=[.119,.185,.29][c],sun=[1,.81,.57][c],sky=[69,143,202][c];
        const matte=base[c]*(fill+lit*sun*1.15)+[98,53,37][c]*bounce+rim*(sky+(233-sky)*Math.max(0,Math.min(1,.5+nx)));
        const chrome=(v>0?sky+76:base[c])*reflection+(strip?128:0)+rim*sky;
        pixels.data[(j*w+i)*4+c]=(metal?chrome:matte)+spec*sun*260;
      }
    }
    ctx.putImageData(pixels,left,top);
  }
  platform(470,381,193,70,['#0d192b','#344253','#19253a','#81463a','#ffb778']);
  material(470,240,142,[225,80,39],48,false);
  platform(745,420,123,52,['#312739','#664043','#d88754','#f4ae5a']);
  material(745,330,90,[239,178,119],190,true);
  platform(211,441,124,40,['#14273e','#2c6676','#59989b','#fdcc79']);
  material(211,369,72,[196,213,201],320,false);
  ctx.resetTransform();
}
