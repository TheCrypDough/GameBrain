import {tile} from './atlas.mjs';

const colors=['#ffd052','#87edcf','#f899b8','#a8caff'];
const label=seat=>'P'+(seat+1);
export function markPlayers(canvas,data,group,seat){
  const g=canvas.getContext('2d');
  for(const [at,[u,v]] of data.points.entries()){
    const present=group.heroes.map((m,i)=>m.here===at?i:-1).filter(i=>i!==-1);
    for(const [n,i] of present.entries()){
      const x=u*tile+(n-(present.length-1)/2)*40,y=v*tile-59;
      g.beginPath();g.arc(x,y,19,0,2*Math.PI);g.fillStyle=colors[i];g.fill();
      g.lineWidth=4;g.strokeStyle=i===seat?'#fff':'#202824';g.stroke();
      g.font='bold 20px system-ui';g.textAlign='center';g.fillStyle='#0d1e1d';g.fillText(label(i),x,y+7);
    }
  }
}
