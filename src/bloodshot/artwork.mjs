export function newArtwork(){
  const canvas=document.createElement('canvas');
  const pen=canvas.getContext('2d',{willReadFrequently:true});
  function setSize(w,h){canvas.width=w;canvas.height=h}
  function print(){return pen.getImageData(0,0,canvas.width,canvas.height)}
  function preset(key){
    setSize(384,384);
    pen.translate(192,192);
    function mark(path,color){
      pen.fillStyle=color;
      pen.fill(new Path2D(path));
    }
    if(key==='swift'){
      mark('M-175 -76 L-22 -45 L156 -125 L65 -34 L141 -30 L-17 29 L-138 128 L-73 17 Z','#fc7042');
      mark('M-175 -76 L-22 -45 L-73 17 Z M-22 -45 L156 -125 L3 1 L-73 17 Z','#fff1cc');
    }else if(key==='tide'){
      pen.beginPath();pen.arc(37,-55,83,0,Math.PI*2);pen.fillStyle='#ff843d';pen.fill();
      for(let i=0;i<3;i++){
        mark('M-175 6 Q-93 -58 -9 -2 T171 -16 L171 15 Q74 90 -9 28 T-175 40 Z',i===1?'#49c4bc':'#fdf1dc');
        pen.translate(0,47);
      }
    }else{
      pen.strokeStyle='#ffc459';pen.lineWidth=17;pen.beginPath();pen.arc(0,0,120,0,Math.PI*2);pen.stroke();
      mark('M0 -188 L34 -38 L158 0 L34 37 L0 188 L-34 37 L-158 0 L-34 -38 Z','#fff3d4');
      mark('M0 -188 L0 0 L34 -38 Z M158 0 L0 0 L34 37 Z M0 188 L0 0 L-34 37 Z M-158 0 L0 0 L-34 -38 Z','#f59333');
      mark('M0 -31 L26 0 L0 31 L-26 0 Z','#183747');
    }
    return print();
  }
  async function png(file,active){
    if(file.size>4194304||file.size<33||file.type!=='image/png')throw Error('Choose a PNG up to 4 MiB.');
    const header=new DataView(await file.slice(0,24).arrayBuffer());
    const w=header.getUint32(16),h=header.getUint32(20);
    if(header.getUint32(0)!==0x89504e47||header.getUint32(4)!==0x0d0a1a0a||header.getUint32(8)!==13||
      header.getUint32(12)!==0x49484452||!w||!h||w>2048||h>2048)
      throw Error('Use a PNG up to 2,048 pixels on each side.');
    const image=await createImageBitmap(file).catch(()=>{throw Error('This PNG did not open. Try exporting it again.');});
    try{
      if(!active())return;
      if(image.width!==w||image.height!==h)throw Error('Check this PNG’s orientation.');
      setSize(w,h);
      pen.drawImage(image,0,0);
      return print();
    }finally{image.close();}
  }
  return {preset,png};
}
