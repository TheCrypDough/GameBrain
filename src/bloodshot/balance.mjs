import {StudioError} from '../studio-fields.mjs';

// Only first-party clip IDs in rebuilt projects. Preserve the original
// balance within a group by adding a fixed offset to each source gain.
function group(clip,sources){
  if(clip.audio===false)return;
  if(clip.video!==false)return sources?.includes(clip.src)?'location':undefined;
  if(clip.id==='narration'||clip.id.startsWith('speech'))return 'voice';
  if(clip.id.startsWith('mix'))return 'mix';
  if(clip.id.startsWith('bed'))return 'bed';
  if(clip.id.startsWith('music'))return 'music';
  if(clip.id.startsWith('effect'))return 'effects';
}

const invalid=()=>new StudioError('Choose levels for the sound in this version. Use whole decibels from −18 to +6.');
export function balanceKit(kit,fields){
  const {project,audible}=kit;
  const {balance,first,until,cues}=fields;
  const archive=balance!==undefined&&fields.mixPack==='export';
  if(fields.mixPack!==undefined&&(!archive||
      Object.keys(fields).some(k=>!['mixPack','balance','audio','stamp','rate','sound'].includes(k))))throw invalid();
  if(!archive&&balance!==undefined&&(cues!=='find'||first===undefined||until===undefined))throw invalid();
  if(!archive&&cues!=='find')return kit;
  const rows=project.clips.map(clip=>({clip,key:group(clip,audible)}));
  const groups=[...new Set(rows.filter(({clip,key})=>key&&
    (archive||clip.at<Number(until)&&clip.at+clip.duration>Number(first))).map(r=>r.key))];
  if(balance===undefined)return {...kit,groups};
  const offsets=new Map();
  if(typeof balance!=='string'||balance.length>120)throw invalid();
  for(const pair of balance.split(',')){
    const hit=/^([a-z]+)=(-?[1-9]|-1[0-8])$/u.exec(pair);
    if(!hit||!groups.includes(hit[1])||Number(hit[2])>6||offsets.has(hit[1]))throw invalid();
    offsets.set(hit[1],Number(hit[2]));
  }
  const clips=rows.map(({clip,key})=>offsets.has(key)?
    {...clip,gain_db:+((clip.gain_db??0)+offsets.get(key)).toFixed(3)}:clip);
  const change={...project,clips};
  if(!archive)return {...kit,groups,project:change};
  const notes=kit.documents['Read me.md']+'\n## Mix B\n\nRelative changes apply to each selected group across the full edit. Audition the whole film before sharing.\n\n'+
    [...offsets].map(([key,db])=>'- '+key+' '+(db>0?'+':'')+db+' dB').join('\n')+'\n';
  return {...kit,project:change,filename:kit.filename.replace(/\.zip$/u,'-mix-b.zip'),
    documents:{...kit.documents,'Read me.md':notes,'cut.json':JSON.stringify(change,null,2)+'\n'}};
}

// Read only the input measurements of the finished preview. The filter's
// transformed output goes to a null muxer and never touches the AAC.
export async function encodedLevels(measure){
  try{
    const log=await measure(['-hide_banner','-nostdin','-nostats','-i','review.mp4',
      '-map','0:a:0','-af','loudnorm=print_format=json','-f','null','-']);
    const match=[...log.matchAll(/\[Parsed_loudnorm_0 @ [^\]\r\n]+\]\s*(\{[^{}]{1,2048}\})/giu)].at(-1);
    if(!match)return;
    const report=JSON.parse(match[1]);
    function number(raw){
      if(raw==='-inf')return null;
      if(typeof raw!=='string'||!/^[-+]?\d{1,3}(?:\.\d{1,6})?$/u.test(raw)||Number(raw)<-200||Number(raw)>40)
        throw Error('Invalid meter reading.');
      return +Number(raw).toFixed(1);
    }
    return {lufs:number(report.input_i),peak:number(report.input_tp)};
  }catch{
    // Optional. The host may only have the rendering subset of FFmpeg.
  }
}
