// Each run holds the first opaque part label, simple directional shading
// and a repeat count. A zero label is empty space.
export function decodeGate({gate,samples}){
  if(!gate||!samples)return null;
  return samples.map(data=>{
    const encoded=atob(data);
    const pixels=new Uint16Array(gate.width*gate.height);
    const word=i=>encoded.charCodeAt(i)+256*encoded.charCodeAt(i+1);
    let at=0;
    for(let i=0;i<encoded.length;i+=4){
      const end=at+word(i+2);
      pixels.fill(word(i),at,end);at=end;
    }
    if(at!==pixels.length)throw Error('Incomplete camera samples.');
    return pixels;
  });
}

export function visibility(labels,gate,id){
  const hits=labels.map(frame=>{
    let n=0;
    for(const pixel of frame)if((pixel&1023)===id)n++;
    return n;
  });
  const max=Math.max(...hits);
  return {hits,max,best:max?hits.indexOf(max):-1,total:gate.width*gate.height};
}

function drawFrame(ctx,image,labels,i,id){
  const frame=labels[i];
  for(let j=0;j<frame.length;j++){
    const shade=frame[j]>>10,part=frame[j]&1023;
    const value=part===id?[121+shade*8,88+shade*9,44+shade*5]:
      part?[25+shade*4,45+shade*5,49+shade*5]:[10,21,23];
    const k=j*4;
    image.data[k]=value[0];image.data[k+1]=value[1];image.data[k+2]=value[2];image.data[k+3]=255;
  }
  ctx.putImageData(image,0,0);
}

function strip(canvas,{hits,max},at){
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,w,h);
  const step=w/hits.length;
  ctx.fillStyle='#a8efcd';
  if(max)hits.forEach((n,i)=>{
    if(n)ctx.fillRect(i*step,h,Math.ceil(step),-Math.max(2,h*n/max));
  });
  ctx.fillStyle='#f4c878';
  ctx.fillRect((at+.5)*step-2,0,4,h);
}

export function shotFinder($,study,pick,seek){
  const labels=decodeGate(study);
  if(!labels)return null;
  const {gate,parts}=study;
  const canvas=$('view'),track=$('hits'),button=$('find');
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(gate.width,gate.height);
  let result,id,at=0;
  $('locator').hidden=false;
  $('route').hidden=true;
  $('legend').hidden=true;
  $('mode').onclick=()=>{
    const plan=$('route').hidden;
    $('route').hidden=$('legend').hidden=!plan;
    $('gate').hidden=plan;
    $('mode').textContent=plan?'Show shot':'Show plan';
  };
  button.onclick=()=>{if(result.best>=0)seek(result.best);};
  function column(event,n){
    const box=event.currentTarget.getBoundingClientRect();
    return Math.max(0,Math.min(n-1,Math.floor((event.clientX-box.left)*n/box.width)));
  }
  canvas.onclick=event=>{
    const box=canvas.getBoundingClientRect();
    const y=Math.floor((event.clientY-box.top)*gate.height/box.height);
    const word=labels[at][gate.width*y+column(event,gate.width)];
    if(word&1023)pick(parts[(word&1023)-1]);
  };
  track.onclick=event=>seek(column(event,labels.length));
  return (i,p)=>{
    const label=parts.indexOf(p)+1;
    if(label!==id){
      id=label;result=visibility(labels,gate,id);
      button.disabled=result.best<0;
    }
    at=i;
    drawFrame(ctx,image,labels,i,id);
    strip(track,result,i);
    const visible=result.hits[i];
    const amount=visible?Math.max(.01,Math.round(10000*visible/result.total)/100)+'% of samples':'No samples';
    $('seen').textContent=amount+' · '+result.hits.filter(Boolean).length+' of '+labels.length+
      ' frames include '+p.name+'.';
  };
}
