import {readFile} from 'node:fs/promises';
import {streamLibraryZip} from '../library-zip.mjs';
import {levelKind} from './kinds.mjs';
import {courseFiles} from '../range/kit.mjs';

const json=value=>JSON.stringify(value,null,2)+'\n';

export async function downloadCourse(response,take,html,recheck){
  const {data,genre}=take;
  const {pack,layout}=levelKind(genre);
  const portable=pack(data);
  const documents={'index.html':html,'level.json':json(portable)};
  const {path,profile,files,assets}=courseFiles(take,layout(data),portable.level);
  documents['godot/course.json']=json(profile);
  for(const name of files){
    const source=await readFile(new URL(name,path),'utf8');
    documents[name==='README.md'?name:'godot/'+name]=source.replace(/\r\n?/gu,'\n');
  }
  Object.assign(documents,assets);
  return streamLibraryZip(response,null,{filename:'GameBrain-level.zip',documents,files:[],timestamp:take.created_at,recheck});
}
