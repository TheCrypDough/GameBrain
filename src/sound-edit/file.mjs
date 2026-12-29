import {hz,interval,maxTime,maxTracks,validate} from './mix.mjs';

export const maxAudio=12*1024*1024;
export const maxSession=48*1024*1024;
const maxInfo=32*1024;
export function budget(scene,sources){
  validate(scene);
  if(sources.length!==scene.tracks.length)throw new Error('Include the sound for each track.');
  let bytes=0;
  for(const [i,s] of sources.entries()){
    if(!s||s.sampleRate!==hz||![1,2].includes(s.numberOfChannels)||!Number.isInteger(s.length)||
       s.length<1||s.length>hz*maxTime)throw new Error('Use up to 30 seconds of mono or stereo audio per track.');
    bytes+=s.length*s.numberOfChannels*4;
    interval(scene,i,s);
  }
  if(bytes>maxSession)throw new Error('This session is over 48 MiB. Remove or shorten a recording.');
  return bytes;
}
// A local copy includes the decoded tracks, even muted or trimmed portions.
// Never package the guide movie, labels from the Library or team messages.
export function pack(scene,sources){
  budget(scene,sources);
  const info=new TextEncoder().encode(JSON.stringify({
    format:'gamebrain-sound-1',scene,channels:sources.map(s=>[s.numberOfChannels,s.length])
  }));
  const view=new DataView(new ArrayBuffer(4));view.setUint32(0,info.length,true);
  const parts=[view.buffer,info];
  for(const s of sources)for(let ch=0;ch<s.numberOfChannels;ch++)parts.push(s.getChannelData(ch));
  return new Blob(parts,{type:'application/octet-stream'});
}
export async function unpack(file,create){
  const invalid=()=>{throw new Error('Open a complete GameBrain sound edit.');};
  if(file.size<5||file.size>maxSession+maxInfo+4)invalid();
  const n=new DataView(await file.slice(0,4).arrayBuffer()).getUint32(0,true);
  if(!n||n>maxInfo||n+4>file.size)invalid();
  let data;
  try{data=JSON.parse(await file.slice(4,n+4).text())}catch{invalid()}
  if(data?.format!=='gamebrain-sound-1'||!Array.isArray(data.channels)||data.channels.length>maxTracks)invalid();
  const {scene,channels}=data;
  const sizes=channels.map(row=>{
    if(!Array.isArray(row)||row.length!==2)invalid();
    return {numberOfChannels:row[0],length:row[1],sampleRate:hz};
  });
  let p=n+4;
  if(p+budget(scene,sizes)!==file.size)invalid();
  const sources=[];
  for(const [nc,length] of channels){
    const source=create(nc,length,hz);
    for(let channel=0;channel<nc;channel++){
      const samples=new Float32Array(await file.slice(p,p+length*4).arrayBuffer());
      if(samples.length!==length||samples.some(v=>!Number.isFinite(v)||Math.abs(v)>16))invalid();
      source.getChannelData(channel).set(samples);
      p+=length*4;
    }
    sources.push(source);
  }
  return {scene,sources};
}
