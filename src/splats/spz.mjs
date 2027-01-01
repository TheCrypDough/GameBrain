// Host-only decoder for the base format described at https://github.com/nianticlabs/spz.
// Read only the records in the declared streams. The original compressed file
// stays pinned. Neither a full expanded capture nor a browser codec is needed.
import { constants,createGunzip,createZstdDecompress } from 'node:zlib';
import { drawLimit,fileLimit,maxCount } from './input.mjs';

class SpzError extends Error {}
const invalid=()=>new SpzError('Check the SPZ export. Choose an intact base SPZ v1–4 with up to 1.5 million points and 64 MiB.');
const extensions=()=>new SpzError('Export a plain SPZ without extensions or a Gaussian PLY. Studio cannot apply these extra records.');
const blockSize=4096;
const chunkSize=64*1024;

// The cursor exists for one compressed stream. It rejects an incomplete final
// record and any extra output, even when it arrives in a separate chunk.
async function inflated(input,stream,read) {
  const iterator=stream[Symbol.asyncIterator]();
  let pending=Buffer.alloc(0);
  const buffer=Buffer.allocUnsafe(72*blockSize); // degree 4 uses 24 RGB triples
  async function take(n) {
    let at=0;
    while(at<n) {
      if(!pending.length) {
        const {done,value}=await iterator.next();
        if(done)throw invalid();
        pending=value;
      }
      const size=Math.min(n-at,pending.length);
      pending.copy(buffer,at,0,size);
      pending=pending.subarray(size);
      at+=size;
    }
    return buffer.subarray(0,n);
  }
  try {
    stream.end(input);
    const result=await read(take);
    if(pending.length||!(await iterator.next()).done||stream.bytesWritten!==input.length)throw invalid();
    return result;
  } finally {
    stream.destroy();
  }
}

function layout(header,legacy) {
  if(header.length<(legacy?16:32)||header.readUInt32LE(0)!==0x5053474e)throw invalid();
  const version=header.readUInt32LE(4),count=header.readUInt32LE(8);
  const bands=header[12],bits=header[13];
  if(legacy?(version<1||version>3):version!==4)throw invalid();
  if(count<1||count>maxCount||bands>4||bits>24)throw invalid();
  if(header[14]&~1)throw extensions();
  const widths=[version===1?6:9,1,3,3,version<3?3:4];
  if(bands)widths.push(3*bands*(bands+2));
  if(legacy) {
    if(header[15]!==0)throw invalid();
  } else {
    if(header.readUInt32LE(16)!==32)throw extensions();
    if(header[15]!==widths.length||header.subarray(20,32).some(Boolean))throw invalid();
  }
  return {version,count,degree:Math.min(bands,3),widths,unit:2**-bits};
}

function sections(bytes,{widths,count}) {
  let at=32+widths.length*16;
  if(at>bytes.length)throw invalid();
  const inputs=widths.map((width,i)=>{
    const offset=32+i*16,size=bytes.readBigUInt64LE(offset);
    if(size<4n||size>BigInt(bytes.length-at)||bytes.readBigUInt64LE(offset+8)!==BigInt(width*count))throw invalid();
    const start=at;
    at+=Number(size);
    if(bytes.readUInt32LE(start)!==0xfd2fb528)throw invalid();
    return bytes.subarray(start,at);
  });
  if(at!==bytes.length)throw invalid();
  return inputs;
}

function orientation(bytes,offset,version,rotation) {
  let major=3,packed=0;
  if(version>=3) {
    packed=bytes.readUInt32LE(offset);
    major=packed>>>30;
  }
  let sum=0;
  for(let k=3;k>=0;k--) {
    if(k===major)continue;
    const value=version<3?bytes[offset+k]/127.5-1:
      (packed&512?-1:1)*(packed&511)*Math.SQRT1_2/511;
    packed>>>=10;
    rotation[k]=value;
    sum+=value*value;
  }
  // Allow rounding at the equator in old 8-bit XYZ captures.
  if(sum>1.02)throw invalid();
  rotation[major]=Math.sqrt(Math.max(0,1-sum));
  if(sum>1)for(let k=0;k<4;k++)rotation[k]/=Math.sqrt(sum);
}

function receiver({version,count,degree,widths,unit}) {
  const used=Math.min(count,drawLimit),stride=3*(degree+1)**2;
  const points=new Float32Array(14*used),color=degree?new Float32Array(used*stride):undefined;
  const rotation=new Float32Array(4);
  let visible=0;
  async function plane(index,take) {
    const width=widths[index];
    let target=0;
    for(let start=0;start<count;start+=blockSize) {
      const rows=Math.min(blockSize,count-start),bytes=await take(rows*width);
      const half=version===1&&index===0?new DataView(bytes.buffer,bytes.byteOffset,bytes.length):null;
      for(let i=0;i<rows;i++) {
        const use=start+i===Math.floor((target+.5)*count/used);
        const offset=i*width,at=target*14;
        // Check the two fallible values even outside the deterministic sample.
        if(index===4)orientation(bytes,offset,version,rotation);
        if(half)for(let k=0;k<3;k++) {
          const value=half.getFloat16(offset+2*k,true);
          if(!Number.isFinite(value))throw invalid();
          if(use)points[at+k]=value;
        }
        if(!use)continue;
        if(index===0&&!half) {
          for(let k=0;k<3;k++)points[at+k]=bytes.readIntLE(offset+3*k,3)*unit;
        } else if(index===1) {
          points[at+13]=bytes[offset]/255;
          if(points[at+13]>=.01)visible++;
        } else if(index===2) {
          for(let k=0;k<3;k++) {
            const value=.5+(bytes[offset+k]/255-.5)*.28209479177387814/.15;
            points[at+10+k]=Math.min(1,Math.max(0,value));
            if(color)color[target*stride+k]=value;
          }
        } else if(index===3) {
          for(let k=0;k<3;k++)points[at+3+k]=Math.exp(bytes[offset+k]/16-10);
        } else if(index===4) {
          points.set(rotation,at+6);
        } else if(index===5) {
          for(let k=3;k<stride;k++)color[target*stride+k]=(bytes[offset+k-3]-128)/128;
        }
        target++;
      }
    }
    if(target!==used)throw invalid();
  }
  function result() {
    if(!visible)throw new SpzError('No visible points remain. Check opacity in the source capture.');
    return {points,count,directional:!!degree,degree,...(color&&{color})};
  }
  return {plane,result};
}

export async function decodeSpz(bytes) {
  if(!Buffer.isBuffer(bytes)||bytes.length<3||bytes.length>fileLimit)throw invalid();
  try {
    if(bytes[0]===31&&bytes[1]===139&&bytes[2]===8) {
      return await inflated(bytes,createGunzip({chunkSize}),async take=>{
        const info=layout(await take(16),true),capture=receiver(info);
        for(const i of info.widths.keys())await capture.plane(i,take);
        return capture.result();
      });
    }
    const info=layout(bytes,false),inputs=sections(bytes,info),capture=receiver(info);
    for(const [i,input] of inputs.entries()) {
      const stream=createZstdDecompress({chunkSize,params:{[constants.ZSTD_d_windowLogMax]:27}});
      await inflated(input,stream,take=>capture.plane(i,take));
    }
    return capture.result();
  } catch(error) {
    if(!(error instanceof SpzError))throw invalid();
    throw error;
  }
}
