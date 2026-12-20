import {frameAt,smooth} from './board.mjs';
import {coast,orbit,paper,mix,gradient,circle} from './art.mjs';

const serif='GameBrainFraunces',sans='GameBrainBarlow';
let typeReady;
export function loadType(){
  typeReady??=Promise.all([[serif,'editorial'],[sans,'poster']].map(async([family,path])=>{
    const face=await new FontFace(family,'url("/motion/'+path+'.woff2") format("woff2")',{weight:'700'}).load();
    document.fonts.add(face);
    const list=await document.fonts.load('700 48px '+family,'Light 012345');
    if(!list.includes(face))throw Error('Could not verify the title type.');
  })).then(()=>document.fonts.ready).catch(error=>{typeReady=null;throw error});
  return typeReady;
}
const clamp=x=>Math.min(1,Math.max(0,x));
const ease=t=>1-(1-clamp(t))**4;
const tau=Math.PI*2;
const cream='#fff4df';
const font=(family,size)=>'700 '+size+'px '+family+', sans-serif';

function fit(c,text,family,box,lines,upper=false){
  const {w,h}=box;
  const tokens=new Intl.Segmenter('en',{granularity:'grapheme'});
  const content=upper?text.toUpperCase():text;
  const words=content.split(/\s+/);
  let best;
  for(let size=Math.floor(h*.83);size>=8;size=Math.floor(size*.952)){
    c.font=font(family,size);
    const rows=[''];
    const push=part=>{
      const idx=rows.length-1;
      const candidate=(rows[idx]+' '+part).trim();
      if(c.measureText(candidate).width<=w)rows[idx]=candidate;
      else if(rows[idx])rows.push(part);
      else rows[idx]=part;
    };
    for(const word of words){
      if(c.measureText(word).width<w)push(word);
      else{
        let run='';
        for(const {segment} of tokens.segment(word)){
          if(c.measureText(run+segment).width>w){push(run);run=''}
          run+=segment;
        }
        if(run)push(run);
      }
    }
    if(rows.length>lines||rows.length*size*1.10>h)continue;
    const measures=rows.map(s=>c.measureText(s));
    const lengths=measures.map(m=>m.width);
    if(lengths.some(v=>v>w))continue;
    const orphan=rows.length>1&&lengths.at(-1)<Math.max(...lengths)*.38;
    const merit=size*(orphan?.86:1);
    if(!best||best.merit<merit)best={size,rows,lengths,merit};
    if(!orphan)break;
  }
  if(!best)throw Error('Shorten the copy to fit the selected shape.');
  return best;
}
function lettering(c,run,area,family,age,exit,color,center){
  const {size,rows,lengths}=run;
  const line=size*1.10;
  c.save();c.fillStyle=color;c.font=font(family,size);
  c.textAlign='left';c.textBaseline='alphabetic';
  let index=0;
  for(const [i,value] of rows.entries()){
    const y=area.y+(i-(rows.length-1)/2)*line+size*.33;
    const start=area.x+(center?(area.w-lengths[i])/2:0);
    c.save();c.beginPath();c.rect(area.x-9,y-size*.88,area.w+18,size*1.15);c.clip();
    let at=start;
    const words=value.split(' ');
    if(words.length>1&&words.length<9&&!/[\u0591-\u08ff]/u.test(value)){
      for(let j=0;j<words.length;j++){
        const visible=ease((age-Math.min(index*1.85,7))/12);
        c.fillText(words[j],at,y+line*(1-visible-exit));
        at+=c.measureText(words[j]+' ').width;
        index++;
      }
    }else{
      const visible=ease((age-Math.min(index*1.85,7))/12);
      c.fillText(value,start,y+line*(1-visible-exit));
      index++;
    }
    c.restore();
  }
  c.restore();
}
function place(c,image,x,y,w,h){
  const k=Math.min(w/image.width,h/image.height);
  const a=k*image.width,b=k*image.height;
  c.drawImage(image,x-a/2,y-b/2,a,b);
}
function emblem(c,b,logo,x,y,size){
  c.save();
  if(logo)place(c,logo,x,y,size*1.5,size);
  else{
    c.translate(x-size/2,y-size/2);c.scale(size/100,size/100);
    c.fillStyle=b.accent;
    c.fill(new Path2D(b.mark||'M2 76 L26 21 38 21 16 76Z M29 76 51 21 63 21 41 76Z M54 76 76 21 88 21 66 76Z M78 76 88 50 100 50 90 76Z'));
  }
  c.restore();
}
function bars(c,x,y,u,t,color){
  c.save();c.fillStyle=color;
  for(let i=0;i<3;i++){
    const here=(t*24)%54;
    c.globalAlpha=.38+.62*(here>=[4,12,24][i]&&here<[9,17,42][i]?1:0);
    c.fillRect(x+u*i,y,(i===2?1.82:.64)*u,u*.32);
  }
  c.restore();
}
function aperture(c,b,t,n,side,art){
  const into=smooth((n-b.opening+11)/22);
  const out=smooth((n-b.opening-b.demo+12)/24);
  const size=side*(.943+into*.042-out*.057+.012*Math.sin(t*1.85));
  const width=size*(.82+into*.18-out*.032);
  const top=mix(width*.5,size*.085,out),bottom=mix(size*.06,width*.5,into)-width*.41*out;
  const path=new Path2D();
  path.roundRect(-width/2,-size/2,width,size,[top,top,bottom,bottom]);
  c.save();
  c.save();
  c.strokeStyle=b.accent+'83';c.lineWidth=1.2;c.scale(1.045,1.045);c.stroke(path);
  c.scale(1.032,1.032);c.strokeStyle=b.accent+'40';c.stroke(path);
  c.restore();
  c.save();
  c.clip(path);
  const zoom=1.03+.04*into+.045*out+.02*Math.sin(t*.84);
  c.scale(size/1000*zoom,size/1000*zoom);
  c.translate(-500-16*Math.sin(t*.7),-500);
  (b.motif==='coast'?coast:orbit)(c,b,t);
  c.restore();
  c.strokeStyle=b.accent+'ac';c.lineWidth=2;c.stroke(path);
  if(art||b.symbol){
    // Keep the complete product image. The rim moves around it, never
    // trimming the logo or expanding a mock-up past the picture edge.
    c.save();c.clip(path);c.fillStyle=b.ink+'ad';c.fillRect(-size,-size,size*2,size*2);
    const u=width*(.655+.029*Math.sin(t*1.35));
    if(art)place(c,art,0,0,u,u);
    else{
      c.translate(-u/2,-u/2);c.scale(u/100,u/100);c.fillStyle=cream;
      c.fill(new Path2D(b.symbol));
    }
    c.restore();
  }
  c.rotate((into-out)*.75-.36);
  for(let i=0;i<2;i++){
    const r=side*(.535+.026*i);
    c.beginPath();c.arc(0,0,r,1+i*3.19,1.92+i*3.19);
    c.lineWidth=i?1.5:3;c.strokeStyle=b.accent;c.stroke();
    const a=i?4.19:1.92;
    circle(c,Math.cos(a)*r,Math.sin(a)*r,side*.009,b.accent);
  }
  c.restore();
}

export function setup(layout,images={}){
  const {plan:b,width:w,height:h}=layout;
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  // Readback is the main use. Prefer the same software raster path for
  // isolated shot renders, repeated scrubs and sequential playback.
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  const wide=w>h,stack=!wide,u=Math.min(w,h);
  const head=b.type==='screen'?serif:sans;
  const x=wide?w*.065:w*.084;
  const panel=wide?{x:w*.725,y:h*.502,s:u*.823}:{x:w*.5,y:h*.328,s:Math.min(w*.744,h*.424)};
  const box={x,y:h*(wide?.46:.68),w:w-2*x-(wide?w*.45:0),h:h*(wide?.50:.223)};
  const main={...box,y:h*(wide?.42:.661),h:h*(wide?.393:.187)};
  const brand={x:x+u*.07,y:h*(wide?.100:.072),w:w*(wide?.319:.625),h:u*.042};
  const action={x,y:h*(wide?.72:.827),w:box.w*.94,h:u*.068};
  const tag={x,y:h*(wide?.68:.776),w:box.w,h:u*.078};
  const topic=fit(c,b.hook,head,box,wide?3:3,b.type==='poster');
  const name=fit(c,b.title,head,main,3,b.type==='poster');
  const credit=fit(c,b.brand,sans,brand,1,true);
  const invitation=fit(c,b.action,sans,{...action,w:action.w-u*.14},1,true);
  const proof=fit(c,b.unit,sans,tag,1,true);
  const number=fit(c,'8'.repeat(String(b.counter).length),sans,
    {...box,h:h*(wide?.472:.205)},1);
  const grain=c.createPattern(paper(),'repeat');
  const back=gradient(c,w*.1,h*.1,w,h,b.ink,b.ink,'#142b37');
  const draw=n=>{
    const t=n/24,{shot,f,length,value,showUnit}=frameAt(b,n);
    c.save();
    c.fillStyle=back;c.fillRect(0,0,w,h);
    c.save();
    c.translate(panel.x,panel.y);
    const flare=c.createRadialGradient(0,0,0,0,0,panel.s*.9);
    flare.addColorStop(0,b.accent+'63');flare.addColorStop(1,b.accent+'00');
    c.fillStyle=flare;c.fillRect(-w,-h,w*2,h*2);
    aperture(c,b,t,n,panel.s,images.art);
    c.restore();
    c.fillStyle=grain;c.fillRect(0,0,w,h);
    emblem(c,b,images.logo,x+u*.023,brand.y,u*.055);
    lettering(c,credit,brand,sans,30,0,cream,false);
    if(stack)bars(c,w-x-u*.105,brand.y-u*.005,u*.028,t,b.accent);
    const exit=shot<3?smooth((f-length+9)/9):0;
    switch(shot){
      case 1:
        lettering(c,topic,box,head,f+3,exit,cream,stack);
        if(wide)bars(c,x,h*.773,u*.047,t,b.accent);
        break;
      case 2:{
        const up=ease((f+1)/13);
        const center=stack?w/2:box.x;
        c.save();
        c.font=font(sans,number.size);
        c.fillStyle=b.accent;c.textAlign=stack?'center':'left';
        c.textBaseline='alphabetic';c.globalAlpha=up*(1-exit);
        const y=h*(wide?.577:.726)+u*.07*(1-up-exit);
        c.fillText(String(value),center,y,box.w);
        c.restore();
        // Intermediate counts are animation. Never pair one with the claim.
        if(showUnit)lettering(c,proof,tag,sans,(f-b.settle)*2+3,exit,cream,stack);
        else if(f>4){
          c.save();c.globalAlpha=1-smooth((f-b.settle+6)/6);
          const width=box.w*.48,at=stack?(w-width)/2:box.x;
          const v=smooth((f-b.rise)/(b.settle-b.rise));
          c.fillStyle=cream+'44';c.fillRect(at,tag.y,width,3);
          c.fillStyle=b.accent;c.fillRect(at,tag.y,width*v,3);
          c.restore();
        }
        break;
      }
      case 3:{
        lettering(c,name,main,head,f+3,0,cream,stack);
        const up=ease((f-8)/14);
        const a=invitation.lengths[0];
        const span=a+u*.14,offset=stack?(w-span)/2:x,bar=u*.099;
        c.save();c.translate(offset,action.y+bar*(1-up));
        c.globalAlpha=up;
        c.fillStyle=b.accent;
        c.beginPath();c.roundRect(0,-bar/2,span,bar,bar/2);c.fill();
        lettering(c,invitation,{...action,x:bar*.4,y:0},sans,30,0,b.ink,false);
        c.beginPath();c.moveTo(span-bar*.53,-bar*.17);c.lineTo(span-bar*.35,0);c.lineTo(span-bar*.53,bar*.17);
        c.lineWidth=bar*.044;c.strokeStyle=b.ink;c.stroke();
        c.restore();
        break;
      }
    }
    c.restore();
    return canvas;
  };
  draw.sizes={brand:credit.size,hook:topic.size,title:name.size,counter:number.size,unit:proof.size,action:invitation.size};
  return draw;
}
