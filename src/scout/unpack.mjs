export function decodeScene(scene) {
  const result={...scene};
  for (const key of ['terrain','city','street']) {
    const encoded=scene[key];
    let bytes;
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
    else {
      const raw=atob(encoded);
      bytes=new Uint8Array(raw.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
    }
    result[key]=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  }
  return result;
}
