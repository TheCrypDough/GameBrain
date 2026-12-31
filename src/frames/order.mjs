import {StudioError} from '../studio-fields.mjs';
import {defaults} from './spec.mjs';

// A fixed layout and a separate timeline in the tour database. This uses
// the existing example media without reviewing a single panel for the user.
const layout='0b8342fa-8692-482c-aaa2-70788e6c568a';
export const orderCut='7a511882-46e9-4288-8e99-de7a06ba55a6';

export async function openOrder({store,projectId:p,sheetWorker,libraryFiles,check,titles=false}){
  const {content}=store;
  const {sheets}=store.library;
  const path='/studio/projects/'+p+'/content/cuts/'+orderCut;
  if(!content.list(p).some(row=>row.id===orderCut)){
    if(!sheets.list(p).some(s=>s.family===layout)){
      const source=await sheetWorker.movie(sheets,p,check);
      const media=await sheetWorker.inspect(sheets,p,source,check);
      check();
      sheets.save(p,{...defaults('panels'),source,media,id:layout,title:'Courier practice'});
    }
    const sheet=sheets.open(p,layout);
    if(!sheet.outputs.length)await sheetWorker.build({sheets,projectId:p,id:layout,stamp:sheet.stamp,check});
    check();
    const {outputs}=sheets.ready(p,layout,sheet.stamp);
    const [source,music,effect]=sheets.exampleMovie(p)??[];
    if(source?.id!==sheet.source_id||!music||!effect||outputs.length!==4||
      !outputs.every((file,i)=>file.pinned&&file.cell===i+1))
      throw new StudioError('Pin the four original courier shots, movie and sound files to continue.',409);
    for(const file of [source,...outputs,music,effect]){
      await libraryFiles.verify(file);
      check();
    }
    content.openEdit(p,{
      editId:orderCut,title:'Special delivery',format:'landscape',
      clips:outputs.map(({id,sha256})=>({version_id:id,sha256,start_ms:0,end_ms:3000})),
      audioCues:[music,effect].map(({id,sha256},i)=>({
        version_id:id,sha256,kind:i?'effect':'music',start_ms:0,end_ms:12000,level:90,fade_in_ms:0,fade_out_ms:0
      }))
    });
  }
  // A return visit resumes manual changes, even an emptied or unpinned cut.
  const {shots,stamp}=content.shelf(p,orderCut);
  if(titles)return shots.length?path+'/bloodshot#titles-0-0-'+stamp:path+'#timeline';
  return shots.length<2?path+'#timeline':path+(shots.length===2?'/recut':'/recut?aim=control&shot=2');
}

export function courierSource(rows,source){
  // Prefer a creator's own sheet when they return to the panel editor.
  const matches=rows.filter(row=>row.source_id===source);
  return matches.find(row=>row.family!==layout)??matches[0];
}
