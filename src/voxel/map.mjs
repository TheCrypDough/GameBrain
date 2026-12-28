import {palette} from '../blocks/palette.mjs';
import {side,height,index,spot} from './track.mjs';

export function summit(v,x,z){
  for(let y=height-1;y>0;y--)if(v.get(x,y,z))return index(x,y,z);
  return index(x,0,z);
}
export const swatch=id=>'#'+palette[id].toString(16).padStart(6,'0');

export function mapPanel(canvas,pick){
  const ctx=canvas.getContext('2d'),unit=canvas.width/side;
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    const xy=(n,size)=>Math.max(0,Math.min(side-1,Math.floor(n/size*side)));
    pick(xy(e.clientX-rect.left,rect.width),xy(e.clientY-rect.top,rect.height));
  };
  return ({volume,points},cell,next,play)=>{
    for(let x=0;x<side;x++)for(let z=0;z<side;z++){
      const at=summit(volume,x,z),y=spot(at)[1];
      ctx.fillStyle=swatch(volume.data[at]);
      ctx.fillRect(x*unit,z*unit,unit,unit);
      if(y<11){ctx.fillStyle='rgba(12,25,47,'+((11-y)*.025)+')';ctx.fillRect(x*unit,z*unit,unit,unit);}
    }
    if(!play){
      ctx.save();
      ctx.strokeStyle='#121d2388';ctx.lineWidth=2;ctx.setLineDash([5,5]);
      for(let k=16;k<side;k+=16){
        ctx.beginPath();ctx.moveTo(0,k*unit);ctx.lineTo(canvas.width,k*unit);
        ctx.moveTo(k*unit,0);ctx.lineTo(k*unit,canvas.height);ctx.stroke();
      }
      ctx.restore();
    }
    function mark(x,z,color,size,letter){
      ctx.fillStyle=color;ctx.strokeStyle='#132435';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc((x+.5)*unit,(z+.5)*unit,size,0,2*Math.PI);ctx.fill();ctx.stroke();
      if(!letter)return;
      ctx.fillStyle='#132435';ctx.font='bold 22px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(letter,(x+.5)*unit,(z+.5)*unit);
    }
    points.forEach(({x,z},i)=>mark(x,z,i===next?'#fff36d':i<next?'#95cfbb':'#c6fbff',17,'C123G'[i]));
    const [x,,z]=spot(cell);
    mark(x,z,play?'#ff603c':'#fff',play?12:8);
  };
}
