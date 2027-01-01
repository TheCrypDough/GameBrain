import { gzipSync,zstdCompressSync } from 'node:zlib';

// Synthetic layers of lights. Rows span the legacy gzip blocks and the v4
// attribute streams, including non-identity rotations and uneven scales.
export function spzFixture({version=4,degree=1,count=160,change=()=>{},compress=zstdCompressSync}={}) {
  const legacy=version<4,header=Buffer.alloc(legacy?16:32);
  header.write('NGSP');
  header.writeUInt32LE(version,4);
  header.writeUInt32LE(count,8);
  header.set([degree,12,1],12);
  const widths=[version===1?6:9,1,3,3,version<3?3:4];
  if(degree)widths.push(3*degree*(degree+2));
  const parts=widths.map(width=>Buffer.alloc(width*count));
  const [centers,alpha,colors,scales,q,sh]=parts;
  const half=new DataView(centers.buffer,centers.byteOffset,centers.length);
  for(let i=0;i<count;i++) {
    const location=[(i%16-8)*.25,Math.floor(i/16)%8*.375,Math.floor(i/64)%4-2];
    for(let k=0;k<3;k++) {
      const at=i*3+k;
      if(version===1)half.setFloat16(at*2,location[k],true);
      else centers.writeIntLE(location[k]*4096,at*3,3);
    }
    alpha[i]=225;
    colors.set([162,74+i%45,117],i*3);
    scales.set([112,133,98],i*3);
    if(version<3)q.set([128,155,100],i*3);
    else q.writeUInt32LE(((i%4)<<30|200<<20|610<<10|77)>>>0,i*4);
  }
  if(sh)for(let i=0;i<sh.length;i++)sh[i]=112+i%40;
  if(!legacy) {
    header[15]=parts.length;
    header.writeUInt32LE(32,16);
  }
  change(header,parts);
  if(legacy)return gzipSync(Buffer.concat([header,...parts]));
  const table=Buffer.alloc(parts.length*16);
  const streams=parts.map((part,i)=>{
    const stream=compress(part);
    table.writeBigUInt64LE(BigInt(stream.length),i*16);
    table.writeBigUInt64LE(BigInt(part.length),i*16+8);
    return stream;
  });
  return Buffer.concat([header,table,...streams]);
}
