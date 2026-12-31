// The browser holds base64 markup plus decoded media while opening the file.
// Larger productions keep the normal ZIP and stream each clip from disk.
export const portableMediaLimit=96*1024*1024;

// Serialized into a downloaded page. Decode in bounded batches on phones.
export function mediaURL(element,type){
  const text=element.textContent,parts=[];
  for(let i=0;i<text.length;i+=65536){
    const bytes=atob(text.slice(i,i+65536));
    const part=new Uint8Array(bytes.length);
    for(let j=0;j<bytes.length;j++)part[j]=bytes.charCodeAt(j);
    parts.push(part);
  }
  const url=URL.createObjectURL(new Blob(parts,{type}));
  element.remove();
  return url;
}
