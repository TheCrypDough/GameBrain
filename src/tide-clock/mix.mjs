// Rebuild the original foley, retaining individual stems for the editor.
// Studio uses the sound in the checked-in film. This is a separate local CLI.
import {execFile} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

if(process.argv.length!==3||!process.argv[2]?.trim())throw new Error('Choose a new folder for the sound files.');
const run=promisify(execFile);
const kit=resolve(process.argv[2]),result=join(kit,'One turn.wav');
const spec=fileURLToPath(new URL('./sounds.json',import.meta.url));
const options={timeout:180000,maxBuffer:512*1024,windowsHide:true};
await mkdir(kit,{mode:0o700});
await run(process.env.GAMEBRAIN_EARSHOT||'earshot',['make','--spec',spec,'--threads','2','-o',kit],options);

// Source, skip, seconds of dry sound, start frame, rate, gain in dB,
// filter, left to right balance. One frame is exactly 2,000 samples.
const effects=[
  ['window',0,9.5,0,1,-9,'highpass=f=105,lowpass=f=720',-.12],
  ['water',0,9.5,0,1,-5,'highpass=f=82,lowpass=f=2800',-.38],
  ['longcase',0,1.48,0,.72,-1.0,'lowpass=f=820',-.54],
  ['watch',0,.155,2,1.11,-9,'highpass=f=310',.51],
  ['watch',0,.155,14,1.25,-10,'highpass=f=420',.50],
  ['escapement',0,.43,7,.855,-6.4,'lowpass=f=4300',-.08],
  ['escapement',0,.43,24,.81,-6.9,'lowpass=f=3400',.08],
  ['spring',.406,.214,36,.72,-2,'highpass=f=215,lowpass=f=3900',.04],
  ['watch',0,.151,40,.79,-9,'lowpass=f=4200',.02],
  ['spring',.416,.17,53,.82,-3.5,'highpass=f=175,lowpass=f=3900',.04],
  ['watch',0,.131,57,.8,-10,'lowpass=f=4200',0],
  ['bell',0,2.35,114,.428,-10.5,'highpass=f=140,lowpass=f=2600,aecho=0.92:0.82:215|433:0.26|0.11',-.43],
  ['jersey',0,.647,174,1.16,-14.5,'highpass=f=176,lowpass=f=1800',.37],
  ['spring',.426,.245,184,.67,-4,'lowpass=f=2700',.04],
  ['key',.012,.38,194,1.08,-5.5,'highpass=f=530,lowpass=f=6200',-.17],
  ['spring',.393,.277,199,.59,1.4,'highpass=f=87,lowpass=f=1700',.07],
  ['key',.006,.665,204,.82,-5,'highpass=f=246,lowpass=f=6200,aecho=0.9:0.85:48:0.18',.17],
  ['jersey',.06,.56,202,1.29,-18.5,'highpass=f=225,lowpass=f=1600',.28]
];
const {sounds:made}=JSON.parse(await readFile(join(kit,'manifest.json'),'utf8'));
for(const [name] of effects){
  if(!made.some(row=>row.name===name&&row.ok&&row.file===name+'.wav'))throw new Error('Check '+name+' in the Earshot manifest.');
}

const filters=effects.map(([name,skip,length,frame,rate,gain,filter,position],i)=>{
  const bed=name==='window'||name==='water';
  const fade=bed ? 0.26 : name==='watch' ? 0.0006 : 0.004;
  const tail=bed ? 0.5 : name==='bell' ? 0.44 : 0.035;
  return '['+i+':a]atrim=start='+skip+':duration='+length+',asetpts=PTS-STARTPTS,'+
    'afade=t=in:d='+fade+',afade=t=out:st='+(length-tail).toFixed(4)+':d='+tail+','+
    'asetrate='+Math.round(48000*rate)+',aresample=48000,'+filter+',volume='+gain+'dB,'+
    'stereotools=balance_out='+position+',adelay='+2000*frame+'S:all=1[s'+i+']';
});
const sources=effects.map((_,i)=>'[s'+i+']').join('');
filters.push(sources+'amix=inputs='+effects.length+':normalize=0,volume=7.9dB,'+
  'afade=t=out:st=9.195:d=0.294,apad=whole_len=456000,atrim=end_sample=456000[out]');
await run('ffmpeg',['-nostdin','-v','error','-n',...effects.flatMap(([name])=>['-i',join(kit,name+'.wav')]),
  '-filter_complex_threads','1','-filter_complex',filters.join(';'),'-map','[out]','-ac','2','-ar','48000',
  '-c:a','pcm_s16le',result],options);
console.log('Ready to edit',result);
