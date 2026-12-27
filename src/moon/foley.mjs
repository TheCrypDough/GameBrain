// Rebuild the sound of the two original endings from seeded Earshot effects.
// Run in a fresh effects folder. The Studio imports the finished MP4s.
import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

function mix(home){
  const files=[],filters=[];
  // Place sounds on a 24 fps picture. A negative pan favors the left channel.
  function cue(name,frame,{from=0,duration,db=0,pan=0,rate=1,high=50,low=13000,attack=.008,release=.045}){
    const at=frame*2000;
    const gain=Math.pow(10,db/20),left=gain*Math.min(1,1-pan),right=gain*Math.min(1,1+pan);
    const index=files.push(name)-1;
    const start=Math.round(from*48000),length=Math.round(duration*48000);
    const fade=Math.min(length,Math.round(release*48000));
    filters.push(`[${index}:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=start_sample=${start},`+
      `asetpts=N/SR/TB,asetrate=${Math.round(48000*rate)},aresample=48000,highpass=f=${high},lowpass=f=${low},`+
      (name==='spark'?'aecho=.74:.71:48|103|186|349:.37|.25|.18|.12,':'')+
      `atrim=end_sample=${length},apad=whole_len=${length},afade=t=in:ns=${Math.round(attack*48000)},`+
      `afade=t=out:ss=${length-fade}:ns=${fade},pan=stereo|c0=${left.toFixed(6)}*c0|c1=${right.toFixed(6)}*c1,`+
      `adelay=${at}S:all=1[s${index}]`);
  }

  // A breath at the pane, then light catches on the glass in the eye.
  cue('draft',0,{duration:2.81,from:2.2,db:-4,high:120,low:4100,attack:.32,release:.65});
  cue('spark',13,{duration:.69,from:.069,rate:1.11,db:-17,pan:.07,high:1900,low:9200,release:.26});
  cue('spark',16,{duration:.61,from:.108,rate:.99,db:-23,pan:-.2,high:2400,low:7100,release:.33});
  if(home){
    // Paper slips through the window. The rooms go dark one at a time.
    cue('canvas',22,{duration:1.1,db:-9,rate:.66,high:230,low:6150,pan:.17,attack:.15,release:.38});
    cue('draft',25,{duration:1.8,db:4,rate:1.2,attack:.35,release:.64,from:.43,high:220,low:5200});
    cue('winder',36,{duration:.32,rate:1.34,db:-20,pan:-.48,high:140,low:4800});
    cue('winder',43,{duration:.39,rate:1.09,db:-19,pan:.33,high:140,low:4890});
  }else{
    // Stitch the shadow, lift the cut thread, let the paper swing back.
    cue('hem',11,{duration:.64,db:-10,rate:1.23,pan:-.17,high:260,low:7200});
    cue('cord',27,{duration:.78,db:-11,rate:.65,attack:.014,high:185,low:4650});
    cue('winder',41,{duration:.5,rate:.86,db:-11,pan:-.3,low:5400});
    cue('canvas',40,{duration:.86,db:-14,rate:.81,high:300,low:4200,release:.24});
  }
  // The sea begins before the cut at F60. A small engine turns away
  // on one path and idles against a wooden fender on the other.
  cue('swell',51,{duration:3.875,from:8.62,db:3,high:91,low:8600,attack:.62,release:.48});
  cue('propeller',57,{duration:home?2.67:3.625,rate:home?0.72:1.04,from:home?1.5:0,db:home?-12:-8,
    high:78,low:home?1970:1730,attack:home?1.33:.76,release:home?1.03:2.24,pan:home?0.18:-.33});
  if(home){
    cue('spray',93,{duration:.89,rate:.85,db:-15,from:.105,high:180,low:7200,pan:.35});
    cue('mooring',116,{duration:.44,rate:.68,db:-5,high:88,low:925,pan:.42,release:.28});
    cue('timber',116,{duration:1.06,rate:.86,db:-11,high:83,low:3270,attack:.09,pan:.26,release:.35});
  }else{
    cue('spray',86,{duration:.77,rate:.75,db:-15,from:.096,pan:-.12,high:198,low:5900});
    cue('harbor',96,{duration:2,db:-9,rate:.94,high:81,low:1670,pan:-.3,attack:.18,release:.91});
  }
  filters.push(files.map((_,i)=>`[s${i}]`).join('')+`amix=inputs=${files.length}:normalize=0,`+
    `volume=${home?4.6:3.2}dB,atrim=end_sample=288000,afade=t=out:ss=278400:ns=9600[out]`);
  const pcm=execFileSync('ffmpeg',['-nostdin','-v','error','-n','-filter_complex_threads','1',
    ...files.flatMap(name=>['-i',name+'.wav']),'-filter_complex',filters.join(';'),'-map','[out]',
    '-ar','48000','-ac','2','-f','s16le','pipe:1'],{windowsHide:true,maxBuffer:2*1024*1024});
  if(pcm.length!==288000*4)throw Error('Expected six seconds at 48 kHz.');
  // Leave an independent cue in each shot. Taper the exposed edges over
  // two milliseconds, so even a muted or moved neighbour joins quietly.
  for(const [index,[start,end]] of [[0,24],[24,60],[60,144]].entries()){
    const samples=pcm.subarray(start*8000,end*8000);
    for(let i=0;i<96;i++){
      for(const frame of [i,samples.length/4-i-1])for(const offset of [0,2]){
        const at=4*frame+offset;
        samples.writeInt16LE(Math.round(i/95*samples.readInt16LE(at)),at);
      }
    }
    const file=`${home?'sky':'stitch'}-${index+1}.wav`;
    writeFileSync(file,wave(samples),{flag:'wx'});
  }
}

function wave(samples){
  const header=Buffer.from('524946460000000057415645666d7420100000000100020080bb000000ee0200040010006461746100000000','hex');
  header.writeUInt32LE(samples.length+36,4);
  header.writeUInt32LE(samples.length,40);
  return Buffer.concat([header,samples]);
}

mix(false);
mix(true);
