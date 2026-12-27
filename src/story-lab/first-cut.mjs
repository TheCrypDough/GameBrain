import {planOpening,lookLimits} from './first-look.mjs';

// Share one edit decision between the preview, the local print worker
// and the two WebVTT cues. Only the visible lines reach the renderer.
export function openingFilm(draft){
  const clip=planOpening(draft);
  return {version:1,branch:'opening',fps:lookLimits.fps,frames:clip.end,clip,shots:[
    {start:0,end:clip.cut,line:clip.opening},
    {start:clip.cut,end:clip.end,line:clip.clue}
  ]};
}
