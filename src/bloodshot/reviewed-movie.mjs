import {takeLink} from '../register/from-pin.mjs';
import {reviewLinks} from './review-moment.mjs';
import {createHash} from 'node:crypto';
import {required,StudioError} from '../studio-fields.mjs';

const changed=()=>new StudioError('The adjusted movie changed. Render and review it again before pinning.',409);
const invalid=()=>new StudioError('Review the adjusted movie and give the shot a title before pinning.');

// No preview cache or uploaded movie. Replay this exact cut in scratch space
// and compare its identity and bytes before any Library file is retained.
export function reviewedMovie(fields,origin,p,{library,canDirect}={},libraryFiles){
  const {pinTrial,trialTitle,gradeFrame,light,warmth,saved:look}=fields;
  const full=fields.treatment==='full';
  const pin=pinTrial!==undefined||trialTitle!==undefined;
  if(!pin&&gradeFrame===undefined)return;
  if(gradeFrame===undefined||!library||origin?.kind!=='cut')throw invalid();
  if(pin&&(typeof pinTrial!=='string'||!/^[a-f0-9]{64}$/u.test(pinTrial)))throw invalid();
  const title=pin?required(trialTitle,'Shot title',80):'';
  if(!title.isWellFormed()||/[\u0000-\u001f\u007f]/u.test(title))throw invalid();

  return async({handle,path,current,range,sound})=>{
    const {first,until,fps,correction:{start,end}}=range;
    const stream=createHash('sha256');
    for await(const chunk of handle.createReadStream({start:0,autoClose:false}))stream.update(chunk);
    current();
    const digest=stream.digest('hex');
    const proof=createHash('sha256').update(JSON.stringify([
      p,origin.id,origin.stamp,origin.sound,fps,first,until,gradeFrame,start,end,light,warmth,sound,digest,...(look?[look.id]:[]),...(full?['full']:[])
    ])).digest('hex');
    if(!pin)return {proof};
    if(proof!==pinTrial)throw changed();
    const settings=look?(full?'Full look v':'Look v')+look.version:'Light '+light+' · Warmth '+warmth;
    const info={title,tool:'GameBrain · Bloodshot',
      label:'f'+first+'–'+(until-1)+' · '+fps+' fps · '+settings+' · '+(sound?'sound':'silent'),
      credit:'Cut '+origin.id+' · Adjusted f'+(first+start)+'–'+(first+end-1)+(look?' · Look '+look.id:'')+' · Review '+proof,
      rights:'Private adjusted clip. Check the original picture and sound permissions before sharing.'};
    const [saved]=await libraryFiles.retainGeneratedFiles([{filename:'adjusted.mp4',path}],([file])=>{
      current();
      if(file.sha256!==digest||file.preview!=='video/mp4')throw changed();
      return [library.pinReviewedMovie(p,info,file,current)];
    });
    current();
    await libraryFiles.verify(library.version(saved.assetId,saved.versionId));
    current();
    const next=canDirect&&until-first>=2?reviewLinks(p,saved.versionId,Number(gradeFrame)-first,fps):{};
    return {saved:{link:'/studio/library/assets/'+saved.assetId+'#version-'+saved.versionId,...next,
      ...libraryFiles.checkFootage&&takeLink(p,saved.versionId,Number(gradeFrame)-first,fps,until-first)}};
  };
}
