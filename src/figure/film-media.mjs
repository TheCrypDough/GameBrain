import {cleanWave} from '../cast/render.mjs';
import {maxScenes} from './branch-rules.mjs';
import {sampleRate} from './stage-voice.mjs';
import {maxDuration,stageTime} from './stage.mjs';
import {cueKeys} from './inside-voice.mjs';

// Read only the data blocks written by packageMovie, never JS or arbitrary
// pages. This runs on a verified, owner-selected Studio movie in a worker.
// A script terminator in any line of dialogue has already been escaped.
const picture='<script type="application/json" id="picture">';
const media='<script type="application/octet-stream"';
const end='</script>';
const header=/^<script type="application\/octet-stream"(?: data-reel="(\d{1,2})")? data-slot="([a-z -]+)" data-type="([a-z/+-]+)">$/u;
const allowed=new Map([['plate','image/png'],['audio','audio/pcm'],
  ...cueKeys.map(key=>['say-'+key,'audio/pcm']),
  ...['piece','a','b'].map(slot=>[slot,'model/gltf-binary'])]);
function check(ok){
  if(!ok)throw Error('Rebuild this playable revision to make an engine project.');
}
function expected({plan,speaking,mouths}){
  const slots=[];
  for(const slot of ['a','b'])if(plan[slot]?.avatar)slots.push(slot);
  for(const slot of ['plate','piece'])if(plan[slot])slots.push(slot);
  if(mouths)slots.push('audio');
  if(speaking)for(const key of Object.keys(speaking))slots.push('say-'+key);
  return slots;
}

export function unpackFilm(page,branch){
  const i=page.indexOf(picture),j=page.indexOf(end,i+picture.length);
  check(i>0&&j>i&&j-i<4*1024*1024);
  const data=JSON.parse(page.toString('utf8',i+picture.length,j));
  const scenes=branch?data.scenes:[data];
  check(Array.isArray(scenes)&&scenes.length>=(branch?2:1)&&scenes.length<=maxScenes);
  const packets=scenes.map(scene=>{
    check(stageTime(scene.plan).frames<=maxDuration&&scene.figures.length>=1&&scene.figures.length<=2);
    return {scene,assets:new Map(),need:new Set(expected(scene))};
  });
  let cursor=j+end.length,total=0;
  while(page.indexOf(media,cursor)===cursor){
    const a=page.indexOf('>',cursor)+1,b=page.indexOf(end,a);
    check(a>cursor&&a-cursor<144&&b>a);
    const match=header.exec(page.toString('utf8',cursor,a));
    check(match&&branch===(match[1]!==undefined));
    const reel=Number(match[1]??0),slots=match[2].split(' '),type=match[3];
    const row=packets[reel];
    check(row&&slots.every(slot=>allowed.get(slot)===type));
    let bytes=Buffer.from(page.toString('latin1',a,b),'base64');
    total+=bytes.length;
    check(bytes.length&&total<=48*1024*1024);
    if(type==='audio/pcm'){
      check(bytes.length%2===0&&bytes.length<=48*sampleRate);
      bytes=cleanWave(bytes,sampleRate);
    }
    for(const slot of slots){
      check(row.need.delete(slot));
      row.assets.set(slot,bytes);
    }
    cursor=b+end.length;
  }
  check(packets.every(row=>!row.need.size)&&page.indexOf('<script type="module">',cursor)===cursor);
  return {packets,targets:branch?data.targets:[[-1,-1]],compiled:data.compiled??packets.map(()=>null)};
}
