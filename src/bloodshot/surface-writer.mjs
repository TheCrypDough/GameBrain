import {encodeMovie,PrintIssue,need} from './film-frames.mjs';
import {paintPrint} from './surface-ink.mjs';
import {foregroundAt} from './foreground.mjs';

self.onmessage=async({data:{mesh,texture,options,fps,clip}})=>{
  try{
    const {width,height,frames}=mesh;
    need(frames.length>=2&&frames.length<=180,'Choose the original clip and track the surface again.');
    const hits=Array(frames.length).fill(null);
    let printed=0;
    const result=await encodeMovie(clip,{width,height,frames:frames.length,fps,limit:64*1024*1024,
      paint(ctx,i){
        const cover=foregroundAt(options.foreground,i);
        if(paintPrint(ctx,frames[i].vertices,texture,options,hit=>{hits[i]=hit;},cover))printed++;
      }});
    need(printed,'No print was visible. Check the foreground, opacity and PNG transparency.');
    postMessage({...result,printed,hits},[result.buffer]);
  }catch(error){
    postMessage({error:error instanceof PrintIssue?error.message:
      'The local movie could not be finished. Try a shorter selection or a different browser.'});
  }
};
