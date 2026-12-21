import {StudioError} from '../studio-fields.mjs';
import {defaults} from './spec.mjs';

// A private exercise on the courier's fourth shot. These fixed IDs let an
// interrupted tour continue without adding a second project or review.
const layout='2a09ed45-82f5-45f5-b461-d721b78a0250';
const first='d1eac87b-6b4a-48ba-a0fc-1a5e0ddd76b7';
const second='f7505c98-0116-4172-b542-10caa43a6810';

export async function chimeReview({store,projectId,sheetWorker,recordingEditor,libraryFiles,check}){
  const {sheets,edits}=store.library;
  const book=store.frameNotes;
  const p=projectId;
  const issue=()=>new StudioError('Check the example project and pin the original courier files again.',409);
  const prior=sheets.list(p).find(s=>s.family===layout);
  if(!prior){
    const source=await sheetWorker.movie(sheets,p,check);
    const media=await sheetWorker.inspect(sheets,p,source,check);
    check();
    sheets.save(p,{...defaults('panels'),source,media,id:layout,title:'Special delivery'});
  }
  const sheet=sheets.open(p,layout);
  if(!sheet.outputs.length)await sheetWorker.build({sheets,projectId:p,id:layout,stamp:sheet.stamp,check});
  check();
  const panel=sheets.open(p,layout).outputs.find(o=>o.cell===4);
  const [picture,score,fx]=sheets.exampleMovie(p)??[];
  if(!panel?.pinned||sheet.source_id!==picture?.id||!score||!fx)throw issue();
  // Music and effects span all four 72-frame shots. Delay the effects
  // by seven frames so the chime follows the flash on source 44.
  const plan={title:'The last chime',main:panel.id,format:'landscape',fps:24,from:0,to:72,
    mic:fx.id,micOffset:209,bed:score.id,bedOffset:216,micGain:86,bedGain:38};
  async function print(id,fields){
    check();
    const saved=edits.save(p,{...plan,...fields,id});
    if(saved.output){
      if(!saved.output.pinned)throw issue();
      await libraryFiles.verify(saved.output);check();
      return saved.output.id;
    }
    const {versionId}=await recordingEditor.render({edits,projectId:p,id,stamp:saved.stamp,check});
    return versionId;
  }
  const a=await print(first,{});
  const b=await print(second,{parent:first,from:8,micOffset:216});
  check();
  const {file,clock,pass}=book.open(p,a);
  const review=pass??book.save(p,a,{digest:file.sha256,clock,parent:null,notes:[{
    id:'letter-box',frame:44,category:'audio',resolved:false,
    text:'Which chime fits the flash? Replay both cues.',
    marks:[{kind:'circle',points:[{x:.8,y:.55},{x:.95,y:.77}]}]
  }]});
  return a+'/'+review.id+'#check-cut-'+b;
}
