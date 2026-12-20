import { streamLibraryZip } from '../library-zip.mjs';
import { StudioError } from '../studio-fields.mjs';
import { bake } from '../moves/path.mjs';

export async function verifyReferences(files,set) {
  if(!files)throw new StudioError('Enable the managed Library on this Studio host before checking files.',409);
  for(const item of set.items){
    try { await files.verify(item.file) }
    catch { throw new StudioError('Reference '+item.index+' no longer matches the saved Library file. Restore the original or save a new set.',409) }
  }
}
const json=value=>JSON.stringify(value,null,2)+'\n';
export function referencePackage(set){
  const {motion,board,shot}=set;
  // Only the fields the creator can inspect here. No original filenames,
  // local project or task identifiers, source links, board notes or prompts.
  const references=set.items.map(({index,tag,role,cue,proxy,start,end,credit,rights,file:f})=>({
    index,tag,role,cue,proxy,start,end,
    path:`media/${String(index).padStart(2,'0')}-${role}.${f.extension}`,
    type:f.kind,bytes:f.size,sha256:f.sha256,credit,rights
  }));
  const manifest={format:'gamebrain.shot.v1',purpose:'Private local production',version:set.version,
    title:set.title,method:set.method,shape:set.shape,fps:set.fps,frames:set.frames,
    frameRule:'Zero-based, both endpoints included',action:set.action,keep:set.keep,avoid:set.avoid,
    ...(shot&&{shot:{version:board.version,position:set.placement}}),
    ...(motion&&{camera:{version:motion.version,path:'camera.json',source:motion.stamp}}),
    references};
  const documents={'shot.json':json(manifest),'direction.txt':set.script+'\n'};
  if(motion)documents['camera.json']=json(bake(motion.spec));
  return {documents,files:references.map(({path},i)=>({path,version:set.items[i].file})),
    timestamp:set.clearance?.at,filename:'gamebrain-shot-v'+set.version+'.zip'};
}
export async function downloadReferences(response,files,refs,projectId,id,check) {
  const set=refs.forExport(projectId,id);
  await verifyReferences(files,set);
  return streamLibraryZip(response,files,{...referencePackage(set),recheck(){
    check();
    if(refs.forExport(projectId,id).check!==set.check)throw new StudioError('Reopen the reviewed set.',409);
  }});
}
