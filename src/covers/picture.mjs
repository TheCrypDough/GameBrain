import {cropWindow,formats,kept} from './model.mjs';

export const letter=i=>String.fromCharCode(65+i);

export function subject(canvas,image,card,hint,format,changed){
  const ctx=canvas.getContext('2d');
  const w=image.naturalWidth,h=image.naturalHeight;
  const scale=Math.min(640/w,288/h);
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  function paint(){
    const {width,height}=canvas;
    ctx.drawImage(image,0,0,width,height);
    const crop=cropWindow(w,h,format()),visible=kept(crop,card.point);
    ctx.fillStyle='rgba(4,10,18,.6)';
    ctx.beginPath();ctx.rect(0,0,width,height);ctx.rect(crop.x*width,crop.y*height,crop.width*width,crop.height*height);ctx.fill('evenodd');
    if(card.point){
      ctx.beginPath();
      ctx.arc(card.point.x*width,card.point.y*height,10,0,2*Math.PI);
      ctx.lineWidth=9;ctx.strokeStyle='#10121d';ctx.stroke();
      ctx.lineWidth=5;ctx.strokeStyle=visible?'#8ffadb':'#ffc494';ctx.stroke();
    }
    hint.textContent=visible===null?'Tap the subject or use the arrow keys.':visible?'Subject in view':'Subject outside this crop';
    hint.toggleAttribute('data-bad',visible===false);
    canvas.setAttribute('aria-label','Mark the main subject. '+hint.textContent+
      (card.point?' '+Math.round(card.point.x*100)+'% across, '+Math.round(card.point.y*100)+'% down.':''));
  }
  const clamp=n=>Math.min(1,Math.max(0,n));
  function place(x,y){card.point={x:clamp(x),y:clamp(y)};paint();changed();}
  canvas.onclick=e=>{
    const box=canvas.getBoundingClientRect();
    place((e.clientX-box.left)/box.width,(e.clientY-box.top)/box.height);
  };
  canvas.onkeydown=e=>{
    const {x,y}=card.point??{x:.5,y:.5};
    const d=e.shiftKey ? .1 : .025;
    const moves={ArrowLeft:[x-d,y],ArrowRight:[x+d,y],ArrowUp:[x,y-d],ArrowDown:[x,y+d],
      Home:[0,y],End:[1,y],Enter:[x,y],' ':[x,y]};
    if(Object.hasOwn(moves,e.key)){e.preventDefault();place(...moves[e.key]);}
  };
  paint();
  return paint;
}

export function titleRows(text,fits){
  const rows=[];
  let line='';
  for(const word of text.split(' ')){
    const joined=line?line+' '+word:word;
    if(fits(joined)){line=joined;continue;}
    if(line)rows.push(line);
    line='';
    for(const c of word){
      if(line&&!fits(line+c)){rows.push(line);line='';}
      line+=c;
    }
  }
  if(line)rows.push(line);
  if(rows.length<=2)return rows;
  const last=Array.from(rows[1]);
  while(last.length&&!fits(last.join('')+'…'))last.pop();
  return [rows[0],last.join('').trimEnd()+'…'];
}

// Local proof with titles and cropped pictures. Keep private notes, source
// filenames, project labels and image metadata off the sheet.
export async function contactSheet(trial,sources){
  const size=formats[trial.format],cols=2,rows=Math.ceil(trial.cards.length/cols);
  const paper=document.createElement('canvas');
  const gutter=36,w=Math.round(size.width*2),h=Math.round(size.height*2);
  const pitch=w+gutter,depth=h+150;
  paper.width=cols*pitch+gutter;paper.height=rows*depth+90;
  const ctx=paper.getContext('2d');
  ctx.fillStyle='#111821';ctx.fillRect(0,0,paper.width,paper.height);
  ctx.fillStyle='#e8edf1';ctx.font='bold 24px sans-serif';
  ctx.fillText('Cover test '+trial.version+'  /  '+size.name,gutter,45);
  for(const [i,card] of trial.cards.entries()){
    const image=sources.get(card.version),width=image.naturalWidth,height=image.naturalHeight;
    const crop=cropWindow(width,height,trial.format),x=gutter+i%cols*pitch,y=84+Math.floor(i/cols)*depth;
    ctx.drawImage(image,crop.x*width,crop.y*height,crop.width*width,crop.height*height,x,y,w,h);
    ctx.fillStyle=i===trial.pick?'#acefd8':'#afc1d7';ctx.font='bold 20px sans-serif';
    ctx.fillText(letter(i)+(i===trial.pick?'   /   My choice':''),x,y+h+34);
    ctx.fillStyle='#f2f6ff';ctx.font='bold 25px sans-serif';
    const title=titleRows(card.title,line=>ctx.measureText(line).width<=w);
    title.forEach((line,index)=>ctx.fillText(line,x,y+h+70+index*32,w));
  }
  const blob=await new Promise(resolve=>paper.toBlob(resolve,'image/png'));
  if(!blob)throw Error('The comparison could not be exported on this device.');
  const link=document.createElement('a'),url=URL.createObjectURL(blob);
  link.download='cover-test-'+trial.version+'.png';link.href=url;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
