import {hasMotion} from './lettering-motion.mjs';
import {faces,checkCards,sidecar} from './lettering.mjs';
import {subRip,webVtt} from '../workspace/caption-text.mjs';
import {localArchive} from './local-archive.mjs';

const json=value=>JSON.stringify(value,null,2)+'\n';
const numbered=i=>'line'+String(i+1).padStart(2,'0');

// Keep one clean master for editing and a second, optional picture
// with the browser's exact typography. Native fonts vary by platform.
export function titleProject({fps,width,height,frames,cards,boxes},printed=false){
  const base={id:'film',track:0,at:0,in:0,duration:frames,fit:'contain',src:'shot'};
  const project={version:1,rate:String(fps),size:[width,height],
    media:{shot:printed?'captioned.mp4':'clean.mp4'},markers:{},clips:[base]};
  for(const [i,box] of boxes.entries()){
    const {first,until,size,w,h,x,y,lineHeight,ink,plate,lines}=box;
    const name=numbered(i);
    project.markers[name]={clip:'film',edge:'start',offset:first};
    if(printed)continue;
    const style=faces[cards[i].style];
    project.media[name+'Plate']={type:'solid',color:plate};
    project.media[name+'Words']={type:'text',text:lines.join('\n').replaceAll('\t',' '),color:ink,
      size,line_height:lineHeight,align:'center',valign:'center',weight:style.weight==='bold'?'bold':'regular'};
    const clip={at:first,in:0,duration:until-first,audio:false,rect:[x,y,w,h]};
    if(box.transform)clip.transform=box.transform;
    project.clips.push({...clip,id:name+'Background',src:name+'Plate',track:1},
      {...clip,id:name+'Text',src:name+'Words',track:2});
  }
  return project;
}

function guide(state){
  return [
    'GameBrain · Titles and captions · Version '+state.format.split('/')[1],'',
    'Keep this ZIP private. It contains the original clip, its metadata, any sound and every line of text.',
    'Reopen the intact ZIP in Content Studio → Edit and release → Titles and captions → Open title ZIP.',
    'To share the result, send just the captioned MP4, or send the clean MP4 and a subtitle file.','',
    'The first frame here is f'+state.start+' on the source clock. The preview runs for '+state.frames+' frames at '+state.fps+' fps.',
    'The captions and Bloodshot timelines start at zero here. Check the join and each gap at playback speed.',
    'GameBrain reads lettering.json and clean.mp4. The source edit stays on its original host.','',
    'Bloodshot 0.1.1 or 0.1.2 · Extract a copy in a new folder. Keep the movies beside the JSON files.',
    'layers.json contains separate text and background clips. Change the text and keep the size and words inside the box.',
    ...(state.format==='gamebrain-titles/3'?['Protected areas are local guides in lettering.json. Select a line and open Keep a detail visible to inspect its box.']:[]),
    ...(state.cards.some(hasMotion)?['Keep the transform keys on each text clip and its backing together. Subtitle files contain timing and words only.']:[]),
    'Native rendering of text layers may need Metal on macOS. The native system font can differ from the browser.',
    '    bloodshot project validate layers.json',
    '    bloodshot project inspect layers.json --at f'+state.cards[0].first,
    ...(state.printed?['','cut.json uses the finished browser lettering. Check it with Linux or Mac and FFmpeg 8 or newer.',
      '    bloodshot project render cut.json -o review.mp4']:['','Make the captioned MP4 first to include a finished cut.json too.']),
    '','External timeline edits do not change the original ZIP.',''
  ].join('\n');
}

export async function titlePackage(model,printed,signal,onProgress){
  const {width,height,fps,start,frames,clip,cards}=model;
  checkCards(cards,frames);
  const format=cards.some(row=>row.zone)?'gamebrain-titles/3':cards.some(hasMotion)?'gamebrain-titles/2':'gamebrain-titles/1';
  const state={format,width,height,fps,start,frames,printed:!!printed,cards};
  const track=sidecar(cards,fps);
  const files={'clean.mp4':clip,'lettering.json':json(state),'layers.json':json(titleProject(model)),
    'captions.srt':subRip(track),'captions.vtt':webVtt(track),'Read me.txt':guide(state)};
  if(printed){
    files['captioned.mp4']=printed;
    files['cut.json']=json(titleProject(model,true));
  }
  return localArchive(files,signal,onProgress);
}
