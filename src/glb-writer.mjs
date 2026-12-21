import { endianness } from 'node:os';
import { encodeGlbDocument } from './glb-model.mjs';

// Writers own the schema and share packing, alignment and typed accessors.
export function glbWriter(data){
  const chunks=[];
  let offset=0;
  function node(info,parent) {
    const i=data.nodes.push(info)-1;
    (parent===undefined?data.scenes[0].nodes:data.nodes[parent].children).push(i);
    return i;
  }
  function append(bytes,target) {
    const view=data.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1;
    const pad=(4-bytes.length%4)%4;
    chunks.push(bytes,Buffer.alloc(pad));
    offset+=bytes.length+pad;
    return view;
  }
  function accessor(values,n,target,bounds=false) {
    let bytes=Buffer.from(values.buffer,values.byteOffset,values.byteLength);
    if(endianness()==='BE') {
      bytes=Buffer.from(bytes);
      if(values.BYTES_PER_ELEMENT===2)bytes.swap16(); else bytes.swap32();
    }
    const spec={bufferView:append(bytes,target),componentType:values instanceof Float32Array?5126:values instanceof Uint16Array?5123:5125,
      count:values.length/n,type:n===1?'SCALAR':'VEC'+n};
    if(bounds) {
      const min=Array(n).fill(Infinity),max=Array(n).fill(-Infinity);
      for(let i=0;i<values.length;i++){
        const k=i%n;
        min[k]=Math.min(min[k],values[i]);
        max[k]=Math.max(max[k],values[i]);
      }
      Object.assign(spec,{min,max});
    }
    return data.accessors.push(spec)-1;
  }
  return { data,node,accessor,append,finish() {
    data.buffers[0].byteLength=offset;
    return encodeGlbDocument(data,Buffer.concat(chunks));
  }};
}
