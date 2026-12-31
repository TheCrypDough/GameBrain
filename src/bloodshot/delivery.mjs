import {streamLibraryZip} from '../library-zip.mjs';
import {StudioError} from '../studio-fields.mjs';

export function deliver(response,libraryFiles,kit,fields,recheck,printer){
  if(fields.first!==undefined||fields.until!==undefined||fields.mark!==undefined||fields.follow!==undefined){
    if(!printer)throw new StudioError('Enable local Bloodshot previews on the Studio host first.',409);
    return printer(response,kit,fields,recheck);
  }
  return streamLibraryZip(response,libraryFiles,{...kit,recheck});
}
