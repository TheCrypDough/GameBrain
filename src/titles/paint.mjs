import {width as W,height as H} from './model.mjs';

// Original sets for a production that does not have a key image yet.
const skies={
  ember:['#301932','#df5842','#ffb462','#fff2b7','#3e1832','#120f20'],
  tide:['#071734','#167895','#90e8d3','#e1fbe1','#082446','#010f27'],
  paper:['#e2c584','#f6e7ae','#ffcb95','#e9603e','#265654','#132928'],
  pulse:['#060623','#592986','#f53880','#ffce6c','#241148','#090929']
};
function scenery(c,{theme,align}){
  const [top,middle,low,sun,rock,dark]=skies[theme];
  const x=align==='left'?941:align==='right'?338:640;
  const y=align==='center'?197:292;
  let seed=37;
  const rand=()=>((seed=16807*seed%2147483647)/2147483647);
  const sky=c.createLinearGradient(0,0,0,500);
  sky.addColorStop(0,top);sky.addColorStop(.69,middle);sky.addColorStop(1,low);
  c.fillStyle=sky;c.fillRect(0,0,W,H);
  if(theme!=='paper'){
    c.fillStyle=sun;
    for(let n=0;n<380;n++){
      const r=rand()**3*2+.35;
      c.globalAlpha=.78*rand();c.fillRect(W*rand(),366*rand(),r,r);
    }
    c.globalAlpha=1;
    const glow=c.createRadialGradient(x,y,32,x,y,384);
    glow.addColorStop(0,sun+'94');glow.addColorStop(1,sun+'00');
    c.fillStyle=glow;c.fillRect(0,0,W,H);
  }
  c.fillStyle=sun;
  c.beginPath();c.arc(x,y,theme==='pulse'?147:117,0,Math.PI*2);c.fill();
  if(theme==='pulse'){
    c.fillStyle=sky;
    for(let i=0;i<9;i++)c.fillRect(x-155,y+i*17,310,i+2);
  }else if(theme==='tide'){
    c.fillStyle='#aee6df';c.globalAlpha=.6;
    for(let i=0;i<58;i++){
      const a=rand()*6.283,d=rand()**.55*98;
      c.beginPath();c.arc(x+Math.sin(a)*d,y+Math.cos(a)*d,rand()**3*15,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;
  }
  for(let i=0;i<37;i++){
    const sy=95+rand()*325;
    c.fillStyle=low+'44';c.fillRect(rand()*W,sy,15+rand()*200,.5+rand()*2);
  }
  for(let j=0;j<4;j++){
    c.globalAlpha=.32+j*.21;
    c.fillStyle=j===3?dark:rock;
    const phase=rand()*6.28;
    if(theme==='pulse'){
      for(let sx=0;sx<W;){
        const h=(8+Math.abs(x-sx)*.27)*rand()*(1.64-j*.21)+22;
        const w=12+rand()*49;
        c.fillStyle=j<2?rock:dark;c.fillRect(sx,470-h,w,h+2);
        c.fillStyle=j===1?low:'#59e8fe';
        for(let r=0;r<h-14;r+=9)if(rand()<.42)c.fillRect(sx+4,478-h+r,rand()>.7?w-9:4,1.8);
        sx+=w;
      }
    }else{
      const ridge=sx=>385+j*29-Math.abs(sx-x)*(.24-j*.016)
        +Math.sin(sx*.014+phase)*30+Math.sin(sx*.04-.6*phase)*15+Math.sin(sx*.1+j)*5+rand()*6;
      c.beginPath();c.moveTo(0,H);
      for(let sx=0;sx<=W;sx+=4){
        const h=ridge(sx);
        c.lineTo(sx,h);
        if(j===3&&rand()>.45){
          const tree=5+rand()**2*47;
          c.lineTo(sx+2,h-tree);c.lineTo(sx+4,h);
        }
      }
      c.lineTo(W,H);c.fill();
    }
  }
  c.globalAlpha=1;
  const water=c.createLinearGradient(0,471,0,H);
  water.addColorStop(0,middle);water.addColorStop(1,dark);
  c.fillStyle=water;c.fillRect(0,471,W,H-471);
  for(let i=0;i<1700;i++){
    const sy=rand(),sx=rand()*W;
    c.globalAlpha=.12+rand()*.45;
    c.fillStyle=Math.abs(x-sx)<rand()*(220-120*sy)?sun:rand()>.45?low:dark;
    c.fillRect(sx,472+sy*246,(2+rand()*33)*(sy+.6),.4+rand()*sy*3);
  }
  c.globalAlpha=1;
  if(theme!=='pulse'){
    c.fillStyle=dark;
    for(let i=0;i<8;i++){
      const bx=x-202+rand()*310,by=y-26+rand()*64,r=4+rand()*10;
      c.beginPath();c.moveTo(bx-r,by);
      c.quadraticCurveTo(bx-r*.3,by,bx,by+r*.32);
      c.quadraticCurveTo(bx+r*.3,by,bx+r,by-r*.25);
      c.quadraticCurveTo(bx+r*.45,by,bx,by+r*.58);c.fill();
    }
  }
}
function cover(c,image,{zoom,x,y}){
  const s=Math.max(W/image.width,H/image.height)*zoom/100;
  const w=image.width*s,h=image.height*s;
  c.fillStyle='#111718';c.fillRect(0,0,W,H);
  c.drawImage(image,(W-w)*x/100,(H-h)*y/100,w,h);
}
function lines(c,text,length){
  const list=[];
  for(const word of text.split(/\s+/u)){
    const prev=list.at(-1),trial=prev+' '+word;
    if(prev&&c.measureText(trial).width<=length)list[list.length-1]=trial;
    else if(c.measureText(word).width<=length)list.push(word);
    else{
      let part='';
      const glyphs=new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(word);
      for(const {segment} of glyphs){
        if(part&&c.measureText(part+segment).width>length){list.push(part);part='';}
        part+=segment;
      }
      list.push(part);
    }
  }
  return list;
}
function fit(c,text,width,start,sizeMin,limit,font){
  for(let size=start;;size-=2){
    c.font=font(size);
    const rows=lines(c,text,width);
    if(rows.length<=limit||size<=sizeMin)return {rows,size};
  }
}
export function paint(c,d,image){
  const {align,theme}=d;
  c.save();
  if(image)cover(c,image,d);else scenery(c,d);
  const center=align==='center',right=align==='right';
  const shade=center?c.createLinearGradient(0,H,0,60):c.createLinearGradient(right?W:0,0,right?0:W,0);
  const opacity=d.strength/100;
  shade.addColorStop(0,'rgba(4,9,19,'+Math.min(1,opacity+.31)+')');
  shade.addColorStop(.52,'rgba(4,9,19,'+opacity+')');
  shade.addColorStop(1,'rgba(4,9,19,.04)');
  c.fillStyle=shade;c.fillRect(0,0,W,H);
  const x=center?W/2:right?W-80:80;
  const length=center?1070:790;
  const serif=theme==='ember'||theme==='paper';
  const text=d.title||'Your title';
  const face=theme==='paper'?'italic 700 ':theme==='ember'?'500 ':'900 ';
  const font=size=>face+size+'px '+(serif?'Georgia,serif':theme==='pulse'?'Impact,Arial,sans-serif':'system-ui,sans-serif');
  const main=theme==='pulse'?text.toUpperCase():text;
  c.textAlign=align;c.textBaseline='middle';c.lineJoin='round';
  c.letterSpacing=theme==='pulse'?'1px':'-1.8px';
  const {rows,size}=fit(c,main,length,theme==='pulse'?120:112,34,3,font);
  const step=size*1.08;
  const color=theme==='paper'?'#fff2ba':theme==='ember'?'#ffd694':theme==='tide'?'#9ff8e2':'#9cfbff';
  const first=(center?422:350)-(rows.length-1)*step/2+(d.series?11:0)-(d.line?16:0);
  c.shadowColor='#030512a8';c.shadowBlur=20;c.shadowOffsetY=4;
  c.fillStyle='#fff9ed';c.font=font(size);
  rows.forEach((line,i)=>c.fillText(line,x,first+step*i,length));
  c.letterSpacing='0px';
  if(d.series){
    c.fillStyle=color;c.font='700 22px system-ui,sans-serif';c.letterSpacing='4px';
    c.fillText(d.series.toUpperCase(),x,first-step*.61-27,length);
    c.letterSpacing='0px';
  }
  if(d.line){
    c.fillStyle='#fffcf2';c.font='500 29px system-ui,sans-serif';
    const tag=fit(c,d.line,length,30,19,2,n=>'500 '+n+'px system-ui,sans-serif');
    tag.rows.forEach((line,i)=>c.fillText(line,x,first+(rows.length-.44)*step+26+i*tag.size*1.32,length));
  }
  c.restore();
}
