import {webVtt} from '../captions.mjs';
import {StudioError} from '../studio-fields.mjs';

function reader({kind},{reviewMedia,libraryFiles}){
  const files=kind==='pin'?libraryFiles:reviewMedia;
  if(!files)throw new StudioError('Open this project with its Studio media storage.',409);
  return files;
}

export async function checkSources({sources},host,check){
  for(const source of sources.values()){
    check();
    await reader(source,host).verify(source.media);
  }
  check();
}

// The original browser pack and converted desktop players read this
// exact selection. No title, project, path or Studio IDs go into the ZIP.
export async function selectedFilms({entries,sources},timestamp,host,check){
  await checkSources({sources},host,check);
  const clips=new Map(),assets=new Map();
  function add(name,bytes,open){
    assets.set(name,{path:'gb-cinematics/'+name,bytes,open});
  }
  const events=entries.map(({source,event,returnCue})=>{
    if(!clips.has(source)){
      const ref=sources.get(source);
      const {media,captions,type}=ref;
      const stem='clip-'+(clips.size+1);
      const file=stem+(type==='video/mp4'?'.mp4':'.webm');
      add(file,media.size,()=>reader(ref,host).archiveChunks(media));
      const record={file,sha256:media.sha256};
      if(captions){
        const data=Buffer.from(webVtt(captions));
        const track=stem+'.vtt';
        add(track,data.length,()=>[data]);
        record.captions={file:track,sha256:captions.sha256,language:captions.language,
          lines:captions.cues.map(({start,end,text})=>({startMs:start,endMs:end,text}))};
      }
      clips.set(source,record);
    }
    const row={event,...clips.get(source)};
    if(returnCue)row.returnCue=returnCue.kind==='sound'?
      {...returnCue,file:'return-'+returnCue.sound+'.wav'}:returnCue;
    return row;
  });
  return {events,assets,timestamp,chunks:asset=>asset.open()};
}
