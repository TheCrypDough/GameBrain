import {localArchive} from './local-archive.mjs';
import {inkTransform} from './surface-ink.mjs';
import {attachForeground} from './foreground.mjs';

const json=value=>JSON.stringify(value,null,2)+'\n';
const names={found:'answer',missed:'pass'};

async function artwork(texture,settings){
  // Bloodshot fits a whole rectangle to the tracked square. Bake only
  // placement into its transparent layer. Keep opacity editable there.
  const size=1024;
  const {x,y,step}=inkTransform(texture,settings);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const context=canvas.getContext('2d');
  const image=await createImageBitmap(texture);
  try{
    context.drawImage(image,x*size,y*size,size*texture.width/step,size*texture.height/step);
  }finally{image.close();}
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error()),'image/png'));
}

export function cutFile(state,editable,outcome){
  const {width,height,fps,frames,mark,first,settings}=state;
  const open=editable?'plate':'print';
  const media={[open]:editable?'plate.mp4':'printed.mp4'};
  const clips=[{id:'opening',src:open,track:0,at:0,in:0,duration:frames,fit:'contain'}];
  const markers={reference:{clip:'opening',edge:'start',offset:mark-first}};
  if(editable){
    const edge=Math.min(width,height);
    media.art='art.png';
    clips.push({id:'mark',src:'art',track:1,at:0,in:0,duration:frames,rect:[0,0,edge,edge],
      opacity:settings.opacity/100,audio:false,fit:'contain',pin:{path:'surface.json',plate:'opening',loss:'hide'}});
  }
  if(outcome){
    const what=names[outcome];
    media[what]=what+'.mp4';
    clips.push({id:'ending',src:what,track:0,at:frames,in:0,duration:state.endings[outcome].frames,fit:'contain'});
    markers.result={clip:'ending',edge:'start',offset:0};
  }
  const project={version:1,rate:String(fps),size:[width,height],media,markers,clips};
  if(editable)attachForeground(project,state.foreground);
  return project;
}

function instructions(state){
  return [
    'GameBrain · Editable print v'+state.format.at(-1),'',
    'Private source package. It contains the unprinted shot, artwork, text, any attached endings and their chosen audio.',
    'Keep this original ZIP intact. In GameBrain open Content Studio → Edit and release → Open print ZIP.',
    'To send just the playable result, make a printed MP4, choose Make the print playable and download the playable HTML.','',
    ...(state.span?['Players can act on visible ink from frame '+(state.span[0]+1)+' through '+(state.span[1]+1)+
      ' of the opening, counting from 1. The linear timelines keep the whole shot.','']:[]),
    'Bloodshot 0.1.1 or 0.1.2 · Extract to a new folder and work on a copy.',
    'The opening starts at frame 0 in this folder. It began at f'+state.first+' of the selected source at '+state.fps+' fps.',
    'layers.json pairs the clean MP4 with art.png and surface.json. Replace the square PNG to change the design.',
    'The track hides the mark during loss. The PNG keeps your position and scale. Opacity is on the clip.',
    ...(state.foreground?['The inverted alpha matte keeps the foreground clear between its first and last keys. Edit its shape in Studio or edit the path in layers.json.']:[]),
    'The native layer has no GameBrain light response. Its renderer may need macOS and Metal.','',
    '    bloodshot project validate layers.json',
    '    bloodshot project inspect layers.json --at f'+(state.mark-state.first),'',
    ...(state.printed?[
      'cut.json uses the finished print with its lighting. Check it with a Linux or Mac installation.',
      'Use FFmpeg 8 or newer. The optional linear edits play the whole opening before the ending.',
      'Use a playable movie or game export for interaction.','',
      '    bloodshot project render cut.json -o review.mp4',
      ...Object.keys(state.endings).map(k=>'    bloodshot project render '+names[k]+'.json -o watch-'+names[k]+'.mp4')
    ]:['Make the MP4 before saving to include a finished timeline and linear edits.']),
    '','GameBrain reads its own saved settings. Changes made in another editor stay in that editor.',
    ...(state.artwork==='local'?['ink.rgba contains the custom print pixels in top-down RGBA order. No original PNG metadata is included.']:[]),''
  ].join('\n');
}

export async function printArchive({track,clip,art,texture,settings,words,shots,printed,foreground,span},signal,progress){
  const {mesh,first,fps,frames,mark,roi}=track;
  const {width,height}=mesh;
  const state={format:'gamebrain-print/1',first,fps,frames,mark,roi,width,height,settings,artwork:art,
    words,printed:!!printed,endings:{}};
  if(foreground?.length){
    state.format='gamebrain-print/2';
    state.foreground=foreground;
  }
  if(span){
    state.format='gamebrain-print/3';
    state.span=span;
  }
  const files={'plate.mp4':clip,'surface.json':JSON.stringify(mesh),'art.png':await artwork(texture,settings)};
  signal.throwIfAborted();
  if(art==='local'){
    state.ink=[texture.width,texture.height];
    files['ink.rgba']=new Blob([texture.data]);
  }
  files['layers.json']=json(cutFile(state,true));
  if(printed){
    files['printed.mp4']=printed;
    files['cut.json']=json(cutFile(state,false));
  }
  for(const [key,name] of Object.entries(names)){
    if(!shots[key])continue;
    const {info,blob}=shots[key];
    files[name+'.mp4']=blob;
    state.endings[key]=info;
    if(printed)files[name+'.json']=json(cutFile(state,false,key));
  }
  files['gamebrain.json']=json(state);
  files['Read me.txt']=instructions(state);
  return localArchive(files,signal,progress);
}
