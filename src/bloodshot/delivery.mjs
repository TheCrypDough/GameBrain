import {streamLibraryZip} from '../library-zip.mjs';
import {balanceKit} from './balance.mjs';
import {cueReview} from './cue-review.mjs';
import {reviewedMovie} from './reviewed-movie.mjs';
import {StudioError} from '../studio-fields.mjs';

export function deliver(response,libraryFiles,kit,fields,recheck,printer,details,project,origin,movies){
  if(fields.cueAt!==undefined&&fields.cues!=='find')throw new StudioError('Find sound cues before saving a choice.');
  kit=balanceKit(kit,fields);
  if(fields.balance!==undefined)origin={...origin,balance:fields.balance};
  const trial=reviewedMovie(fields,origin,project,movies,libraryFiles);
  const review=fields.cues==='find'?cueReview(fields,project,origin,details,libraryFiles):trial;
  if(fields.cues===undefined&&fields.keep!==undefined&&(!fields.follow||!details))throw new StudioError('Track a detail before saving.');
  const keep=fields.cues!==undefined||fields.keep===undefined?undefined:async(reading,check)=>{
    const {id,version}=await details.start(libraryFiles,project,origin,reading,fields.keep,check);
    return {id,version,link:'/studio/projects/'+project+'/content/details/'+id};
  };
  if(fields.cues!==undefined||fields.gradeFrame!==undefined||fields.light!==undefined||fields.warmth!==undefined||
      fields.frameA!==undefined||fields.frameB!==undefined||fields.first!==undefined||fields.until!==undefined||fields.mark!==undefined||fields.follow!==undefined){
    if(!printer)throw new StudioError('Enable local Bloodshot previews on the Studio host first.',409);
    return printer(response,kit,fields,recheck,keep,review);
  }
  return streamLibraryZip(response,libraryFiles,{...kit,recheck});
}
