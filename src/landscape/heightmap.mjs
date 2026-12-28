const uint=n=>new Uint8Array([n>>>24,n>>>16,n>>>8,n]);
function chunk(tag,body){
  const name=new TextEncoder().encode(tag);
  let crc=-1;
  for(const block of [name,body])for(const byte of block){
    crc^=byte;
    for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return [uint(body.length),name,body,uint(~crc)];
}

// A canvas image would discard the lower eight elevation bits.
export async function heightmap({samples,codes}){
  const row=1+samples*2,raw=new Uint8Array(row*samples),view=new DataView(raw.buffer);
  for(let y=0,i=0;y<samples;y++){
    for(let x=0;x<samples;x++,i++)view.setUint16(y*row+1+x*2,codes[i]);
  }
  const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
  const z=new Uint8Array(await new Response(stream).arrayBuffer());
  return new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),
    ...chunk('IHDR',new Uint8Array([...uint(samples),...uint(samples),16,0,0,0,0])),
    ...chunk('IDAT',z),...chunk('IEND',new Uint8Array())],{type:'image/png'});
}
