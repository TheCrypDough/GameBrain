// Rebuild the original foley, retaining individual stems for the editor.
// The Studio export uses the checked-in mix. This is a separate local CLI.
import {execFile} from 'node:child_process';
import {mkdir,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';

if(process.argv.length!==3||!process.argv[2]?.trim())throw new Error('Choose a new folder for the sound files.');
const run=promisify(execFile);
const kit=resolve(process.argv[2]),result=join(kit,'Pier.wav');
const spec=fileURLToPath(new URL('./sounds.json',import.meta.url));
const options={timeout:180000,maxBuffer:512*1024,windowsHide:true};
await mkdir(kit,{mode:0o700});
await run(process.env.GAMEBRAIN_EARSHOT||'earshot',['make','--spec',spec,'--threads','2','-o',kit],options);

// Stems may begin before a picture change. Keep the incoming engine
// under the last beat of paper. The waterline is completely silent.
// Name, offset in stem, length, start in the film (seconds), dB, EQ.
const sounds=[
  ['turn',0,0.945,0.554,-4.1,'highpass=f=170'],
  ['fold',.194,.79,.802,-10,'highpass=f=220'],
  ['zip',.042,1.498,2.648,-4.6,'highpass=f=130'],
  ['satchel',0,.433,3.854,-6.4,'highpass=f=64'],
  ['launch',.105,3.186,1.841,-11,'lowpass=f=2900,highpass=f=58'],
  ['shore',0,5.06,0,-.7,'highpass=f=77'],
  ['gears',0,.422,.042,-6,'highpass=f=110'],
  ['gears',0,.410,1.479,-10.5,'highpass=f=110']
];
const {sounds:made}=JSON.parse(await readFile(join(kit,'manifest.json'),'utf8'));
for(const [name] of sounds){
  if(!made.some(row=>row.name===name&&row.ok&&row.file===name+'.wav'))throw new Error('Check '+name+' in the Earshot manifest.');
}

const filters=sounds.map(([name,offset,length,at,gain,eq],i)=>{
 const fade=name==='launch'?.235:name==='shore'?.312:.012;
 return '['+i+':a]atrim=start='+offset+':duration='+length+',asetpts=PTS-STARTPTS,'+eq+',volume='+gain+'dB,'+
   'afade=t=in:d='+fade+',afade=t=out:st='+(length-.059).toFixed(3)+':d=0.055,adelay='+Math.round(at*48000)+'S:all=1['+i+'s]';
});
const tracks=sounds.map((_,i)=>'['+i+'s]').join('');
// Fade before the five-second boundary to leave room for AAC encoding.
filters.push(tracks+'amix=inputs='+sounds.length+':normalize=0,volume=1.9dB,afade=t=out:st=4.937:d=0.031,atrim=end_sample=240000,'+
  'apad=whole_len=312000,atrim=end_sample=312000,aresample=48000[out]');
const args=['-nostdin','-v','error','-n',...sounds.flatMap(([name])=>['-i',join(kit,name+'.wav')]),'-filter_complex_threads','1','-filter_complex',filters.join(';'),'-map','[out]','-ac','2','-ar','48000','-c:a','pcm_s16le',result];
await run('ffmpeg',args,options);
console.log('Ready to edit',result);
