import {hz,interval,limit,space} from './mix.mjs';

export const root=document.querySelector('[data-sound-edit]');
export const get=k=>root.querySelector('[data-se-'+k+']');
export const all=k=>[...root.querySelectorAll('[data-se-'+k+']')];
const palette=['#8adbdb','#d5b2ec','#eeb67a','#92d4a4','#8db7f5','#fc9fa5','#c4d980','#f4babc'];

function waveform(canvas,channels,color,left=0,right=channels[0].length){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  c.fillStyle='#101716';c.fillRect(0,0,w,h);
  c.fillStyle='#223333';
  for(let i=1;i<20;i++)c.fillRect(i*w/20,0,1,h);
  c.fillStyle=color;
  const stride=(right-left)/w,dy=h/channels.length;
  let peak=.08;
  for(const track of channels)for(let j=left;j<right;j++)peak=Math.max(peak,Math.abs(track[j]));
  const magnify=1/peak;
  channels.forEach((data,i)=>{
    const y0=dy*(i+.5);
    for(let x=0;x<w;x++){
      const a=Math.floor(x*stride)+left,b=Math.min(right,Math.floor((x+1)*stride)+left);
      let lo=0,hi=0;
      for(let j=a;j<Math.max(b,a+1);j++){
        lo=Math.min(lo,data[j]);hi=Math.max(hi,data[j]);
      }
      lo*=magnify;hi*=magnify;
      c.fillRect(x,y0-Math.min(1,hi)*dy*.45,1,Math.max(2,(Math.min(1,hi)-Math.max(-1,lo))*dy*.45));
    }
  });
}

export function mixView(mix){
  waveform(get('meter'),[mix.L,mix.R],'#87debf');
}
export function lanes(scene,sources,selected,choose,seek){
  const rows=scene.tracks.map((row,i)=>{
    const t=interval(scene,i,sources[i]);
    const container=document.createElement('div');
    container.className='se-lane';
    const pick=document.createElement('button');
    pick.className='quiet';
    pick.setAttribute('aria-pressed',String(i===selected));
    pick.textContent=(i+1)+' · '+row.kind+(row.mute?' · Muted':'');
    pick.onclick=()=>choose(i);
    const strip=document.createElement('div');
    strip.className='se-strip';
    const canvas=document.createElement('canvas');
    canvas.width=1380;canvas.height=80;
    const full=Math.round(scene.frames*hz/scene.fps);
    const w=canvas.width;
    const a=Math.round(t.at/full*w);
    const span=Math.max(1,Math.round(t.length/full*w));
    const image=document.createElement('canvas');image.width=span;image.height=canvas.height;
    const channels=Array.from({length:sources[i].numberOfChannels},(_,k)=>sources[i].getChannelData(k));
    waveform(image,channels,palette[i],t.skip,t.end-t.at+t.skip);
    const c=canvas.getContext('2d');c.globalAlpha=row.mute ? .38 : 1;
    c.drawImage(image,a,0);c.strokeStyle=palette[i];c.lineWidth=2;c.strokeRect(a+1,1,Math.max(1,span-2),canvas.height-2);
    const head=document.createElement('i');head.className='se-cursor';
    strip.append(canvas,head);
    strip.onclick=e=>{
      const box=strip.getBoundingClientRect();
      choose(i);seek(Math.floor((e.clientX-box.left)/box.width*scene.frames));
    };
    container.append(pick,strip);
    return container;
  });
  get('lanes').replaceChildren(...rows);
}

export function mapView(track,side,progress){
  const canvas=get('map'),c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  c.fillStyle='#121a19';c.fillRect(0,0,w,h);
  const step=18,x=w/2,y=h/2;
  c.lineWidth=1;c.strokeStyle='#2b3b38';
  for(let i=0;i<=20;i++){
    c.beginPath();c.moveTo(x+(i-10)*step,y-180);c.lineTo(x+(i-10)*step,y+180);
    c.moveTo(x-180,y+(i-10)*step);c.lineTo(x+180,y+(i-10)*step);c.stroke();
  }
  c.lineWidth=2;
  for(const r of [1,5,10]){
    c.beginPath();c.arc(x,y,step*r,0,Math.PI*2);c.strokeStyle='#455d57';c.stroke();
  }
  c.font='500 18px system-ui';c.textAlign='center';c.fillStyle='#a3b9b1';
  c.fillText('Front',x,24);c.fillText('Back',x,h-10);c.fillText('L',44,y+7);c.fillText('R',w-44,y+7);
  const here=space(track,progress);
  const dot=([a,b],r,fill)=>{
    c.fillStyle=fill;c.beginPath();c.arc(x+a*step,y-b*step,r,0,Math.PI*2);c.fill();
  };
  if(track.move){
    c.strokeStyle='#f1c987';c.setLineDash([5,6]);c.lineWidth=3;
    c.beginPath();c.moveTo(x+step*track.from[0],y-step*track.from[1]);c.lineTo(x+step*track.to[0],y-step*track.to[1]);c.stroke();c.setLineDash([]);
  }
  c.fillStyle='#99e0c9';c.beginPath();c.moveTo(x,y-16);c.lineTo(x+11,y+13);c.lineTo(x,y+8);c.lineTo(x-11,y+13);c.closePath();c.fill();
  dot(track.from,side==='from'?13:8,'#efb979');
  if(track.move)dot(track.to,side==='to'?13:8,'#f79f9b');
  dot([here.x,here.z],5,'#fff');
  get('location').textContent=here.distance.toFixed(1)+' m · '+
    (Math.abs(here.pan)<.02?'Center':Math.round(100*Math.abs(here.pan))+'% '+(here.pan<0?'left':'right'));
}
export function point(event){
  const canvas=get('map'),box=canvas.getBoundingClientRect();
  const unit=(x,y,n)=>limit(Math.round(((x/y-.5)*n/18)*10)/10,-10,10);
  return [unit(event.clientX-box.left,box.width,canvas.width),-unit(event.clientY-box.top,box.height,canvas.height)];
}
