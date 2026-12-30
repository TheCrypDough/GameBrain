// Shared by Studio caption tracks and the private in-browser cue editor.
export const captionTextLimit = 24000;

export function timestamp(milliseconds) {
  const hours = Math.floor(milliseconds / 3600000);
  const minutes = Math.floor(milliseconds / 60000) % 60;
  const seconds = ((milliseconds % 60000) / 1000).toFixed(3).padStart(6, '0');
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${seconds}`;
}

export function captionText(cues) {
  return cues.map(cue => `${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`).join('\n\n');
}

function escaped(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

export function webVtt(captions) {
  const cues = captions.cues.map(cue => ({ ...cue, text: escaped(cue.text) }));
  return `WEBVTT\n\n${captionText(cues)}\n`;
}

export function subRip({cues}) {
  const time = ms => timestamp(ms).replace('.', ',');
  return cues.map(({start, end, text}, i) =>
    `${i+1}\r\n${time(start)} --> ${time(end)}\r\n${escaped(text).replaceAll('\n','\r\n')}\r\n`).join('\r\n');
}

export const cueLimit=24;
export const cueFileLimit=96*1024;
export const lastTime=359999999;
const modes=['caption','hint','title'];
const frames=['wide','tall','square'];
const signature='GameBrain screen cues';
const record=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key));

// A track is intentionally portable. No recipient, project, source, image or provider data.
export function validateTrack(track){
  if(!record(track,['type','version','frame','mode','cues'])||track.type!==signature||track.version!==1||
      !frames.includes(track.frame)||!modes.includes(track.mode)||!Array.isArray(track.cues))
    throw Error('Choose a GameBrain screen cues file, version 1.');
  if(!track.cues.length||track.cues.length>cueLimit)throw Error('Keep 1 to '+cueLimit+' cues.');
  let previous=0;
  const keys=new Set();
  for(const [i,cue] of track.cues.entries()){
    const name='Cue '+(i+1)+' · ';
    if(!record(cue,['key','start','end','text']))throw Error(name+'Check the cue fields.');
    const {key,start,end,text}=cue;
    if(typeof key!=='string'||!/^[a-z][a-z0-9._-]{0,47}$/u.test(key)||keys.has(key))
      throw Error(name+'Use a unique event name. Start with a lowercase letter and use a–z, 0–9, dot, dash or underscore, up to 48 characters.');
    keys.add(key);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>lastTime||end<=start)
      throw Error(name+'Set the end after the start. Use seconds with up to three decimal places, below 100 hours.');
    if(start<previous)throw Error(name+'Start at or after the previous end ('+(previous/1000)+' s).');
    previous=end;
    if(typeof text!=='string'||!text.trim()||text.length>1200||!text.isWellFormed()||
      /[\u0000-\u0009\u000b-\u001f\u007f]|\n\s*\n|-->/u.test(text)||text.trim()!==text)
      throw Error(name+'Use 1–1,200 characters of plain text without blank lines, extra outer spaces, tabs or -->.');
  }
  if(captionText(track.cues).length>captionTextLimit)
    throw Error('Shorten the track to fit '+captionTextLimit.toLocaleString('en-US')+' characters including timestamps.');
  if(new TextEncoder().encode(trackFile(track)).length>cueFileLimit)throw Error('Keep the cues file under 96 KB.');
  return track;
}

export function trackFile(track){return JSON.stringify(track,null,2)+'\n';}
export function readTrack(text){
  let data;
  try{data=JSON.parse(text);}catch{throw Error('Choose a GameBrain screen cues JSON file.');}
  return validateTrack(data);
}
export function firstTrack(){return {type:signature,version:1,frame:'wide',mode:'caption',cues:[]};}
