import {streamLibraryZip} from '../library-zip.mjs';
import {reviewedMovie} from './reviewed-movie.mjs';
import {StudioError} from '../studio-fields.mjs';

export function deliver(response,libraryFiles,kit,fields,recheck,printer,details,project,origin,movies){
  const review=reviewedMovie(fields,origin,project,movies,libraryFiles);
  if(fields.keep!==undefined&&(!fields.follow||!details))throw new StudioError('Track a detail before saving.');
  const keep=fields.keep===undefined?undefined:async(reading,check)=>{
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
