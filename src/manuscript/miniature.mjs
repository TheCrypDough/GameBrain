import {fileURLToPath} from 'node:url';
import {createPrivateStreamer} from '../private-media.mjs';

const stream=createPrivateStreamer();

// The private tour can stream a screening copy or explicitly pin its exact
// bytes. The path and digest always come from a bundled film, never a form.
export function defineMiniature({url,title,size,digest,frames,captions,kind,frame,lesson,sound}){
  const movie={path:fileURLToPath(url),size,digest,
    type:'video/mp4',disposition:'inline; filename="'+title+'.mp4"'};
  const zip=title.replaceAll(' ','-')+'.zip';
  return Object.freeze({
    title,kind,zip,frame,lesson,sound,
    show(request,response,subtitles,recheck){
      if(subtitles)return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8'}).end(captions);
      return stream(request,response,movie,recheck);
    },
    async source(){
      await stream.verify(movie);
      return {...movie,filename:'camera.mp4',audio:true,frames};
    }
  });
}
