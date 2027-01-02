// Only open our flat, uncompressed export. Never follow a filename, run a
// project command or unpack a file to disk. Check the size and CRC of every
// stored part before handing anything to a decoder.
const MiB=1024*1024;
function check(ok){if(!ok)throw new TypeError('Invalid project archive');}
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;
  return i;
});
const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
export async function readParts(file,signal,limits,maximum=161){
  check(file.size>22&&file.size<=maximum*MiB);
  const results=new Map();
  async function view(offset,n){
    check(offset>=0&&n>=0&&offset+n<=file.size);
    signal.throwIfAborted();
    const v=new DataView(await file.slice(offset,offset+n).arrayBuffer());
    check(v.byteLength===n);
    return v;
  }
  const end=await view(file.size-22,22);
  const count=end.getUint16(10,true),size=end.getUint32(12,true),base=end.getUint32(16,true);
  check(end.getUint32(0,true)===0x06054b50&&end.getUint32(4,true)===0&&end.getUint16(20,true)===0&&
    count===end.getUint16(8,true)&&count>=6&&count<=limits.size&&size<1024&&base+size===file.size-22);
  const index=await view(base,size);
  // The r188 streaming writer originally cleared the descriptor flag in
  // the central directory only. The local header, signed descriptor and
  // CRC below are mandatory for both generations of saved projects.
  const flags=index.getUint32(8,true);
  check(flags===8||flags===0);
  let offset=0,cursor=0;
  for(let i=0;i<count;i++){
    const n=index.getUint16(cursor+28,true),length=index.getUint32(cursor+24,true),crc=index.getUint32(cursor+16,true);
    check(index.getUint32(cursor,true)===0x02014b50&&index.getUint32(cursor+8,true)===flags&&
      index.getUint32(cursor+20,true)===length&&index.getUint32(cursor+30,true)===0&&
      index.getUint16(cursor+34,true)===0&&index.getUint32(cursor+42,true)===offset);
    const name=decode.decode(new Uint8Array(index.buffer,cursor+46,n));
    check(limits.has(name)&&!results.has(name)&&int(length,1,limits.get(name)));
    const header=await view(offset,30+n);
    check(header.getUint32(0,true)===0x04034b50&&header.getUint32(6,true)===8&&
      header.getUint32(26,true)===n&&decode.decode(new Uint8Array(header.buffer,30,n))===name);
    const first=offset+30+n,until=first+length;
    const descriptor=await view(until,16);
    check(until+16<=base&&descriptor.getUint32(0,true)===0x08074b50&&descriptor.getUint32(4,true)===crc&&
      descriptor.getUint32(8,true)===length&&descriptor.getUint32(12,true)===length);
    let computed=0xffffffff;
    for(let at=first;at<until;at+=MiB){
      const bytes=new Uint8Array((await view(at,Math.min(MiB,until-at))).buffer);
      for(let j=0;j<bytes.length;j++)computed=(computed>>>8)^table[(computed^bytes[j])&255];
    }
    check((~computed>>>0)===crc);
    results.set(name,file.slice(first,until,name.endsWith('.mp4')?'video/mp4':'application/octet-stream'));
    offset=until+16;cursor+=46+n;
  }
  check(cursor===size&&offset===base);
  return results;
}

// Metadata is bounded by the short title editor, even for a malformed
// file. Samples come in decode order, so B frames can arrive out of order.
async function titleClock(video,EncodedPacketSink,signal){
  const stamps=[];
  for await(const packet of new EncodedPacketSink(video).packets(undefined,undefined,{metadataOnly:true})){
    signal.throwIfAborted();
    check(stamps.length<1800);
    stamps.push(packet.timestamp);
  }
  const frames=stamps.length;
  const duration=await video.computeDuration();
  const fps=Math.round(frames/duration);
  check(frames&&[24,25,30,48,50,60].includes(fps)&&frames<=fps*30);
  // A short 29.97 clip can come within a millisecond of 30 fps. Allow
  // only rounding to the track's own clock and to microseconds.
  const tolerance=Math.min(.049/fps,.999/await video.getTimeResolution()+1e-6);
  check(Math.abs(duration-frames/fps)<=tolerance);
  stamps.sort((a,b)=>a-b);
  check(stamps.every((t,i)=>Math.abs(t-i/fps)<=tolerance));
  return {frames,fps};
}

export async function checkMovie(blob,info,signal){
  const {Input,MP4,BlobSource,EncodedPacketSink}=await import('../look/mediabunny.min.mjs');
  const input=new Input({source:new BlobSource(blob),formats:[MP4]});
  try{
    const tracks=await input.getTracks();
    const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();
    check(video&&tracks.length===(audio?2:1)&&await video.getCodec()==='avc'&&(!audio||await audio.getCodec()==='aac'));
    if(info?.sound!==undefined)check(!!audio===info.sound);
    const width=await video.getDisplayWidth(),height=await video.getDisplayHeight();
    const codedW=await video.getCodedWidth(),codedH=await video.getCodedHeight();
    check(int(codedW,2,4096)&&int(codedH,2,4096)&&codedW*codedH<=4096*2160);
    check(Math.abs(await video.getFirstTimestamp())<.002);
    if(!info||info.format?.startsWith('gamebrain-titles/'))check(codedW===width&&codedH===height&&await video.getRotation()===0);
    if(!info){
      check(width>=64&&height>=64&&!(width%2||height%2));
      const clock=await titleClock(video,EncodedPacketSink,signal);
      if(audio){
        const start=await audio.getFirstTimestamp(),end=await audio.computeDuration();
        check(int(await audio.getNumberOfChannels(),1,8)&&start>=-.1&&end>Math.max(0,start)&&end<=clock.frames/clock.fps+.1);
      }
      return clock;
    }
    check(info.width?width===info.width&&height===info.height:int(width,2,1280)&&int(height,2,1280));
    check(Math.abs(await video.computeDuration()-info.frames/info.fps)<.002&&
      (await video.computePacketStats()).packetCount===info.frames);
  }finally{input.dispose();}
}
