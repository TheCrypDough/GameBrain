import {sites,revealed} from './rules.mjs';

export function chart(canvas){
  const ctx=canvas.getContext('2d');
  function draw(config,state){
    const {width,height}=canvas.getBoundingClientRect();
    const ratio=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(ratio*width);
    canvas.height=Math.round(ratio*height);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const project=p=>[width*(.5+p.x/20),height*(.54+p.z/17)];
    const points=sites(config).map(project);
    const colors=['#ffb852','#80f2da'];
    const line=(x,y,X,Y)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke()};
    function dot(x,y,r,fill,stroke){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.stroke()}
    }
    ctx.fillStyle='#0b2933';ctx.fillRect(0,0,width,height);
    ctx.lineWidth=1;ctx.strokeStyle='#17404b';
    for(let x=0;x<width;x+=24)line(x,0,x,height);
    for(let y=0;y<height;y+=24)line(0,y,width,y);
    ctx.setLineDash([6,6]);ctx.strokeStyle='#6a989c';
    for(let a=0;a<4;a++)for(let b=a+1;b<4;b++)if(b!==3||revealed(state))line(...points[a],...points[b]);
    ctx.setLineDash([]);
    points.forEach(([x,y],i)=>{
      const lit=(i===1||i===2)&&state.beacons[i-1]!==null;
      const locked=i===3&&!revealed(state);
      for(let j=2;j>0;j--)dot(x,y,20+j*5,'#18515c33','#317079');
      dot(x,y,18,lit?'#f7c777':locked?'#122a35':'#368272','#b9e9d9');
      ctx.fillStyle=lit?'#1c272a':'#fbf3dd';
      ctx.font='bold 16px system-ui';ctx.textAlign='center';ctx.fillText(String(i+1),x,y+5);
      state.boats.forEach((port,slot)=>{
        if(port!==i)return;
        const dx=slot?29:-29;
        dot(x+dx,y+14,11,colors[slot],state.cargo===slot?'white':'#192b31');
        ctx.fillStyle='#15303b';ctx.font='bold 12px system-ui';ctx.fillText(slot?'P':'K',x+dx,y+18);
      });
    });
    return points;
  }
  return {draw};
}
