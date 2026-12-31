import {captionText,captionTextLimit} from '../workspace/caption-text.mjs';

// The editor samples at frame n. At the boundary use the last whole
// millisecond no later than n, once, on the clock of the entire cut.
export function replaceSubtitles({frames,duration,cues},{first,until,fps,lines}){
  if(![24,30].includes(fps)||!Number.isSafeInteger(first)||!Number.isSafeInteger(until)||
    first<0||until>frames||until<=first||until-first>30*fps)
    throw Error('Check the frame range against the original cut.');
  if(!Array.isArray(lines)||!lines.length||lines.length>90)
    throw Error('Choose 1 to 90 subtitle cues for this preview.');
  const time=n=>n===frames?duration:Math.floor(n*1000/fps);
  const a=time(first),b=time(until);
  const before=[],inside=[],after=[],retained=new Map();
  const frame=t=>Math.ceil(t*fps/1000);
  for(const cue of cues){
    if(cue.start<a)before.push({...cue,end:Math.min(a,cue.end)});
    if(cue.end>b)after.push({...cue,start:Math.max(b,cue.start)});
    if(cue.end>a&&cue.start<b){
      const start=Math.max(a,cue.start),end=Math.min(b,cue.end);
      inside.push({start,end,text:cue.text});
      retained.set(frame(start)+'/'+frame(end),{start,end});
    }
  }
  // Keep sub-frame speech timing at a matching pair of sample boundaries.
  // Applying a new translation should not slowly move a consonant.
  let last=0;
  const replacement=lines.map(line=>{
    if(!Array.isArray(line)||line.length!==3)throw Error('Check each subtitle cue.');
    const [start,end,text]=line;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<last||end<=start||end>until-first)
      throw Error('Keep every line within this preview and clear of the others.');
    if(typeof text!=='string'||!text.trim()||text.trim()!==text||!text.isWellFormed()||text.length>180||
      /[\u0000-\u0008\u000b-\u001f\u007f]|\n\s*\n|-->/u.test(text)||text.split('\n').length>2)
      throw Error('Use one or two plain lines per subtitle, up to 180 characters.');
    last=end;
    const match=retained.get((first+start)+'/'+(first+end));
    const piece=match??{start:time(first+start),end:time(first+end)};
    if(piece.start>=piece.end||piece.end>b)throw Error('The line needs more room at the end of the cut.');
    return {...piece,text};
  });
  // A retained start can be a few milliseconds earlier than a new
  // neighbour's end at that same frame.
  for(let i=1;i<replacement.length;i++){
    const prior=replacement[i-1];
    prior.end=Math.min(prior.end,replacement[i].start);
  }
  const middle=replacement.map(c=>({...c}));
  // Join an unchanged line through the edge of the preview. Keep
  // deliberate repetitions at any other boundary.
  if(before.at(-1)?.end===a&&middle[0].start===a&&before.at(-1).text===middle[0].text&&
     cues.some(c=>c.start===before.at(-1).start&&c.end>a&&c.text===middle[0].text))
    middle[0].start=before.pop().start;
  if(after[0]?.start===b&&middle.at(-1).end===b&&after[0].text===middle.at(-1).text&&
     cues.some(c=>c.end===after[0].end&&c.start<b&&c.text===middle.at(-1).text))
    middle.at(-1).end=after.shift().end;
  const next=[...before,...middle,...after];
  if(captionText(next).length>captionTextLimit)
    throw Error('Shorten the full track to 24,000 characters including times.');
  return {inside,replacement,next};
}
