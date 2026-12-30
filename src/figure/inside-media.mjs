import {execFile} from 'node:child_process';
import {readGlbDocument,encodeGlbDocument} from '../glb-model.mjs';
import {StudioError} from '../studio-fields.mjs';

const limit=48*1024*1024;
const error=()=>new StudioError('Keep pictures, models and mixed dialogue under 48 MiB. Try smaller textures or a lighter model.',413);

// Decode a single local frame. Rebuild its pixels rather than copying
// camera location, text chunks, embedded thumbnails or trailers.
export function pictureBytes(bytes,type){
  const fail=()=>new StudioError('Check the scene image and make sure FFmpeg is available for picture exports.',409);
  if(!['image/png','image/jpeg'].includes(type))throw fail();
  return new Promise((resolve,reject)=>{
    const child=execFile(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',[
      '-hide_banner','-v','error','-nostdin','-protocol_whitelist','pipe','-f','image2pipe',
      '-c:v',type==='image/png'?'png':'mjpeg','-threads','1','-i','pipe:0',
      '-map','0:v:0','-frames:v','1','-map_metadata','-1','-c:v','png','-pix_fmt','rgba',
      '-threads','1','-compression_level','3','-f','image2pipe','pipe:1'
    ],{windowsHide:true,encoding:'buffer',timeout:18000,maxBuffer:limit},(err,out)=>{
      if(err||!out.length)return reject(fail());
      resolve(out);
    });
    child.stdin.on('error',()=>reject(fail()));
    child.stdin.end(bytes);
  });
}

// The caller supplies the validated, local-only copy from stageSources.
// Move image views to fresh PNG data. Copy only bytes addressed by the
// model’s accessors. Interleaved views share a destination with zeroed gaps.
export async function portableModel(input,budget){
  const m=await readGlbDocument(input,input.length);
  const offset=28+input.readUInt32LE(12);
  const bin=input.subarray(offset,offset+m.buffers[0].byteLength);
  const buffers=new Map(),pictures=new Map();
  let total=0;
  function reserve(size){
    total+=Math.ceil(size/4)*4;
    if(total>budget)throw error();
  }
  for(const a of m.accessors){
    const index=a.bufferView,view=m.bufferViews[index];
    if(!buffers.has(index)){
      reserve(view.byteLength);
      buffers.set(index,Buffer.alloc(view.byteLength));
    }
    const target=buffers.get(index),begin=view.byteOffset??0;
    const size=({5120:1,5121:1,5122:2,5123:2,5125:4,5126:4})[a.componentType];
    const width=({SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16})[a.type]*size;
    const stride=view.byteStride??width,at=a.byteOffset??0;
    if(stride===width)bin.copy(target,at,begin+at,begin+at+a.count*width);
    else for(let i=0,pos=at;i<a.count;i++,pos+=stride)bin.copy(target,pos,begin+pos,begin+pos+width);
  }
  for(const image of m.images??[]){
    const index=image.bufferView,view=m.bufferViews[index];
    if(buffers.has(index))throw new StudioError('Export the model with separate geometry and texture views.',409);
    if(!pictures.has(index)){
      const begin=view.byteOffset??0;
      const png=await pictureBytes(bin.subarray(begin,begin+view.byteLength),image.mimeType);
      reserve(png.length);pictures.set(index,png);
    }
    image.mimeType='image/png';
  }
  const remap=new Map(),chunks=[],views=[];
  let length=0;
  for(const [id,data] of [...buffers,...pictures]){
    const stride=m.bufferViews[id].byteStride;
    remap.set(id,views.length);
    views.push({buffer:0,byteOffset:length,byteLength:data.length,...(stride&&{byteStride:stride})});
    const padding=(4-data.length%4)%4;
    chunks.push(data,Buffer.alloc(padding));length+=data.length+padding;
  }
  for(const ref of [...m.accessors,...(m.images??[])])ref.bufferView=remap.get(ref.bufferView);
  m.bufferViews=views;m.buffers=[{byteLength:length}];
  return encodeGlbDocument(m,Buffer.concat(chunks,length));
}

export function packMedia(){
  let total=0;
  const entries=[];
  return {
    size:()=>total,
    remaining:()=>limit-total,
    put(slots,type,bytes){
      total+=bytes.length;
      if(total>limit)throw error();
      entries.push({slots,type,bytes});
    },
    assets(){
      return new Map(entries.flatMap(({slots,bytes})=>slots.map(key=>[key,bytes])));
    },
    *parts(index){
      for(const {slots,type,bytes} of entries){
        yield Buffer.from(`<script type="application/octet-stream"${index===undefined?'':' data-reel="'+index+'"'} data-slot="${slots.join(' ')}" data-type="${type}">`);
        for(let i=0;i<bytes.length;i+=3*32768)yield Buffer.from(bytes.subarray(i,i+3*32768).toString('base64'),'ascii');
        yield Buffer.from('</script>');
      }
    }
  };
}
