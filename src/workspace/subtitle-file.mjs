// Subtitle imports are plain UTF-8. Never attach a track to a media
// element or interpret authored text as markup or as a resource URL.
const digits=/^(?:(\d\d):)?([0-5]\d):([0-5]\d)([.,])(\d{3})$/u;
const escapes={amp:'&',lt:'<',gt:'>',nbsp:'\u00a0',quot:'"',apos:"'",'#39':"'"};
function milliseconds(value,vtt){
  const parts=digits.exec(value);
  if(!parts||vtt&&parts[4]!=='.')return NaN;
  const [,h=0,m,s,,ms]=parts;
  return 3600000*Number(h)+60000*Number(m)+1000*Number(s)+Number(ms);
}

export function subtitleCues(text){
  const source=text.replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n');
  if(!source.trim()||/[\0-\x08\x0b-\x1f\x7f]/u.test(source))
    throw Error('Choose a plain text SRT or WebVTT file.');
  const blocks=source.replace(/^\s*\n/u,'').split(/\n(?:[ \t]*\n)+/u);
  if(!blocks.at(-1).trim())blocks.pop();
  blocks[blocks.length-1]=blocks.at(-1).replace(/\n[ \t]*$/u,'');
  const vtt=/^WEBVTT(?:[ \t]|$)/u.test(blocks[0]);
  if(vtt){
    const header=blocks.shift();
    if(header.includes('-->')||header.includes('\n'))throw Error('Leave a blank line after the WebVTT heading.');
  }
  const cues=[];
  for(const block of blocks){
    const label='Cue '+(cues.length+1)+' · ';
    const lines=block.split('\n');
    if(vtt&&/^NOTE(?:[ \t]|$)/u.test(lines[0])&&!block.includes('-->'))continue;
    if(!lines[0].includes('-->')&&(vtt||/^\d+$/u.test(lines[0].trim())))lines.shift();
    const timing=lines.shift()?.trim()??'';
    const times=timing.length<=80?timing.split(/[ \t]+-->[ \t]+/u):[];
    const [start,end]=times.map(s=>milliseconds(s,vtt));
    if(times.length!==2||!(end>start))throw Error(label+'Use start and end times with milliseconds, without placement settings.');
    if(cues.length&&start<cues.at(-1).end)throw Error(label+'Place this after the previous cue without overlap.');
    const value=lines.join('\n');
    if(!value.trim()||value.includes('-->')||/<\/?[\p{L}\d.!][^<>\n]*>/u.test(value))
      throw Error(label+'Use plain words without tags. Leave a blank line between cues.');
    const text=value.replace(/&(amp|lt|gt|nbsp|quot|apos|#39);/gu,(_,key)=>escapes[key]);
    if(text.includes('-->'))throw Error(label+'Remove the timing arrow from the words.');
    cues.push({start,end,text});
  }
  if(!cues.length)throw Error('Choose a file with at least one timed cue.');
  return cues;
}

export async function readSubtitleFile(file){
  if(!file||!file.size||file.size>128*1024)throw Error('Choose an SRT or VTT file up to 128 KiB.');
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
  catch{throw Error('Save the subtitles as UTF-8 and try again.');}
  return subtitleCues(text);
}
