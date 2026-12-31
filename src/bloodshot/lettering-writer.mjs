import {encodeMovie,PrintIssue} from './film-frames.mjs';
import {atFrame,paintWords} from './lettering.mjs';

self.onmessage=async({data:{clip,width,height,frames,fps,boxes}})=>{
  try{
    const result=await encodeMovie(clip,{width,height,frames,fps,limit:96*1024*1024,
      paint(ctx,i){paintWords(ctx,atFrame(boxes,i),i);}});
    postMessage(result,[result.buffer]);
  }catch(error){
    postMessage({error:error instanceof PrintIssue?error.message:
      'The movie could not be finished here. Try a shorter preview in a browser with WebCodecs.'});
  }
};
