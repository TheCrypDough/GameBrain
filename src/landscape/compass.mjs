import {radians} from './traversal.mjs';

export function trailMap(canvas,site){
  const ctx=canvas.getContext('2d');
  const size=canvas.width;
  const map=document.createElement('canvas');
  map.width=map.height=size;
  const ink=map.getContext('2d'),image=ink.createImageData(size,size);
  const unit=512/size;
  for(let row=0;row<size;row++)for(let col=0;col<size;col++){
    const east=-256+unit*(col+.5),north=256-unit*(row+.5);
    const height=site.ground(east,north),delta=height-site.water;
    const grade=height-site.ground(east-1,north+1);
    const light=.95+.24*grade;
    const tones=delta<0?[15,50+38*Math.exp(delta*.09),78+42*Math.exp(delta*.09)]:
      delta<2?[173,157,109]:[49+delta*1.1,105+delta*.74,73+delta];
    image.data.set(tones.map(v=>v*light).concat(255),(row*size+col)*4);
  }
  ink.putImageData(image,0,0);
  return (player,partner,beacon)=>{
    ctx.drawImage(map,0,0);
    function dot(position,r,color){
      ctx.beginPath();
      ctx.arc(size/2+position.east/unit,size/2-position.north/unit,r,0,Math.PI*2);
      ctx.fillStyle=color;
      ctx.fill();
      ctx.lineWidth=3;
      ctx.strokeStyle='#101820';
      ctx.stroke();
    }
    for(const [i,target] of site.route.entries()){
      if(i<=player.index)dot(target,i===player.index?11:6,i===player.index?'#ffc85d':'#d1ffd9');
    }
    ctx.save();
    ctx.translate(size/2+player.east/unit,size/2-player.north/unit);
    ctx.rotate(player.heading*radians);
    ctx.fillStyle='#e3ffff';
    ctx.fillRect(-2,-30,4,29);
    ctx.restore();
    if(beacon)dot(beacon,12,'#ffc85d');
    if(partner)dot(partner,17,'#ff91ae');
    dot(player,9,'#6fedff');
    ctx.font='bold 22px system-ui';
    ctx.fillStyle='#ffffff';
    ctx.shadowColor='#121c22';
    ctx.shadowBlur=6;
    ctx.fillText('N',size*.5-8,23);
    ctx.shadowBlur=0;
  };
}
