// The local renderer supplies at most ten seconds of interleaved signed
// 16-bit stereo at 48 kHz. Never decode an entire recording in the browser.
export function listenSamples(bytes,window,fps){
  const count=(window.to-window.from)*(48000/fps);
  if(!Number.isSafeInteger(count)||count<1||count>480000||bytes.byteLength!==4*count)
    throw Error('The preview does not match this range.');
  const samples=new DataView(bytes);
  return [0,2].map(offset=>{
    const channel=new Float32Array(count);
    for(let i=0;i<count;i++)channel[i]=samples.getInt16(i*4+offset,true)/32768;
    return channel;
  });
}

export function spliceSamples(channels,window,fps,cut){
  const start=(cut.from-window.from)*(48000/fps);
  const end=(cut.to-window.from)*(48000/fps);
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<=start||end>=channels[0].length)
    throw Error('Keep the beginning and end of this pause.');
  return channels.map(original=>{
    const result=new Float32Array(original.length-end+start);
    result.set(original.subarray(0,start));
    result.set(original.subarray(end),start);
    return result;
  });
}

export function cutPeak(channels,window,fps,cut){
  const start=(cut.from-window.from)*(48000/fps);
  const end=(cut.to-window.from)*(48000/fps);
  let peak=0;
  for(let i=start;i<end;i++)peak=Math.max(peak,Math.abs(channels[0][i]),Math.abs(channels[1][i]));
  return peak?Math.round(20*Math.log10(peak)):null;
}
