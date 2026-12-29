import {windowAt} from './timing.mjs';

export function drawStrip(canvas,position,state,result){
  const {proposed,frames,cue,mode,tap}=state;
  const width=canvas.clientWidth;
  if(!width)return;
  const height=mode==='film'?141:186;
  const dpr=Math.min(3,window.devicePixelRatio||1);
  const {first,count}=windowAt(position,frames,width);
  const step=(width-16)/count;
  const g=canvas.getContext('2d');
  canvas.width=width*dpr;
  canvas.height=height*dpr;
  g.scale(dpr,dpr);
  const x=i=>8+(i-first+.5)*step;
  const ink='#171713',aqua='#89ddce',amber='#f6c67b';
  g.textAlign='center';
  for(let i=first;i<first+count;i++){
    const center=x(i);
    g.fillStyle=i===position?'#37403c':i%2===0?'#212321':'#1b1e1c';
    g.fillRect(center-step/2+1,0,step-2,height);
    g.fillStyle=i===position?'white':'#bdc7c2';
    g.font=(frames>9999?'10':'12')+'px monospace';
    g.fillText(i,center,18,step-3);
  }
  function mark(frame,y,label,color){
    const col=x(Math.max(first,Math.min(first+count-1,frame)));
    g.fillStyle=color;
    g.beginPath();
    g.roundRect(col-16,y-14,32,28,5);
    g.fill();
    g.font='bold 13px sans-serif';
    g.fillStyle=ink;
    g.fillText(frame<first?'‹ '+label:frame>=first+count?label+' ›':label,col,y+5);
  }
  for(const [key,label,at,y,paint] of [['a','A',proposed,49,aqua],['b','B',cue,94,amber]]){
    g.fillStyle=paint;
    const start=Math.max(8,Math.min(width-8,x(at)));
    g.fillRect(start,y-1,width-8-start,2);
    mark(at,y,label,paint);
    const action=result.input?.[key];
    if(action?.trigger!=null&&action.trigger>=first&&action.trigger<first+count){
      g.beginPath();g.arc(x(action.trigger),y+16,4,0,2*Math.PI);g.fillStyle='white';g.fill();
    }
  }
  if(mode==='input')mark(tap,141,'↓','#e3cff7');
  g.strokeStyle='white';g.lineWidth=1.4;
  g.strokeRect(x(position)-step/2+1,1,step-2,height-2);
}
