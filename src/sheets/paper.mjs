import {board,png} from '../light-table/pictures.mjs';
import {pose,bounds} from '../light-table/sequence.mjs';
import {gradePixels} from '../look/grade.mjs';
import {size} from './subjects.mjs';

export const blank=()=>({image:null,ink:null,x:0,y:0,zoom:100,flip:false,note:''});
export const occupied=row=>!!(row.image||row.ink);
export const paper=()=>board(size,size);

// Keep ink and the source together when moving a drawing. Map the next
// pen stroke back through that transform to keep the source editable.
export function point(row,x,y){
  const sign=row.flip?-1:1;
  return [(.5+sign*(x-.5-row.x/100)*100/row.zoom)*size,
    (.5+(y-.5-row.y/100)*100/row.zoom)*size];
}
export function paint(row,frame=paper()){
  const g=frame.getContext('2d');
  g.save();g.clearRect(0,0,size,size);
  g.translate(size*(.5+row.x/100),size*(.5+row.y/100));
  g.scale((row.flip?-1:1)*row.zoom/100,row.zoom/100);
  g.translate(-size/2,-size/2);
  if(row.image)g.drawImage(row.image,...bounds(size,size,row.image.width,row.image.height,pose(0),'contain'));
  if(row.ink)g.drawImage(row.ink,0,0);
  g.restore();
  return frame;
}

export function treatment(canvas,mode,look){
  if(mode==='original')return canvas;
  const ctx=canvas.getContext('2d'),image=ctx.getImageData(0,0,size,size),px=image.data;
  if(look)px.set(gradePixels(px,size,size,look));
  else for(let i=0;i<px.length;i+=4){
    const v=mode==='silhouette'?25:Math.round(px[i]*.2126+px[i+1]*.7152+px[i+2]*.0722);
    px[i]=px[i+1]=px[i+2]=v;
  }
  ctx.putImageData(image,0,0);
  return canvas;
}

export function view(canvas,drawing,ghost,lines,empty){
  const w=canvas.width,g=canvas.getContext('2d');
  g.save();g.fillStyle='#faf6ed';g.fillRect(0,0,w,w);
  if(ghost){
    g.globalAlpha=.22;g.drawImage(ghost,0,0,w,w);g.globalAlpha=1;
  }
  if(empty&&!ghost){
    g.fillStyle='#eae5db';g.beginPath();g.arc(w*.5,w*.5,w*.044,0,Math.PI*2);g.fill();
    g.strokeStyle='#716d65';g.lineWidth=w/420;
    g.beginPath();g.moveTo(w*.48,w*.5);g.lineTo(w*.52,w*.5);
    g.moveTo(w*.50,w*.48);g.lineTo(w*.5,w*.52);g.stroke();
  }
  g.drawImage(drawing,0,0,w,w);
  if(lines){
    g.lineWidth=w<400?1:1.5;
    g.strokeStyle='rgba(44,107,123,.56)';g.setLineDash([w/96,w/112]);
    g.beginPath();g.moveTo(w/2,0);g.lineTo(w/2,w);g.stroke();
    g.setLineDash([]);
    for(const line of lines){
      const y=w*line/100;
      g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();
      g.fillStyle='#376d74';g.fillRect(0,y-w/280,w/42,w/140);
      if(w>400){
        g.fillStyle='#28555a';g.fillRect(0,y>w*.04?y-32:y,60,32);
        g.fillStyle='#ffffff';g.font='19px system-ui';g.fillText(line+'%',6,y>w*.04?y-9:y+24);
      }
    }
  }
  g.restore();
}

export async function picture(canvas){
  const blob=await png(canvas);
  return {width:canvas.width,height:canvas.height,png:blob,size:blob.size};
}

function wrap(g,note,x,y,width){
  g.fillStyle='#3d464b';
  for(let font=36;font>=18;font-=2){
    g.font=font+'px system-ui';
    const lines=[];let line='';
    for(const word of note.split(' ')){
      const next=line?line+' '+word:word;
      if(g.measureText(next).width<=width){line=next;continue;}
      if(line)lines.push(line);
      line='';
      for(const c of word){
        if(g.measureText(line+c).width>width){lines.push(line);line='';}
        line+=c;
      }
    }
    if(line)lines.push(line);
    if((lines.length-1)*font*1.3<=245||font===18){
      const spacing=Math.min(font*1.3,245/Math.max(1,lines.length-1));
      lines.forEach((text,i)=>g.fillText(text,x,y+i*spacing,width));
      return;
    }
  }
}

// Labels and notes are intentionally absent from clean images and frames.
export function sheet(frames,title,template,notes,clean){
  if(clean){
    const strip=board(size*3,size),g=strip.getContext('2d');
    frames.forEach((drawing,i)=>g.drawImage(drawing,size*i,0));
    return strip;
  }
  const w=size+56,canvas=board(3*w+56,size+580),g=canvas.getContext('2d');
  g.fillStyle='#eceae3';g.fillRect(0,0,canvas.width,canvas.height);
  g.fillStyle='#1d292e';g.font='bold 61px system-ui';
  g.fillText(title||template[0],56,94,canvas.width-810);
  g.font='36px system-ui';g.textAlign='right';g.fillText(template[0],canvas.width-56,92,660);
  g.textAlign='left';
  frames.forEach((drawing,i)=>{
    const x=56+w*i;
    g.fillStyle='#faf6ed';g.fillRect(x,154,size,size);g.drawImage(drawing,x,154);
    g.fillStyle='#17635f';g.font='bold 42px system-ui';
    g.fillText('0'+(i+1)+'    '+template[1][i],x,224+size,size);
    wrap(g,notes[i].replace(/\s+/gu,' ').trim(),x,285+size,size);
  });
  return canvas;
}
