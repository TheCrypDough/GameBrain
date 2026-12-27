import {fileURLToPath} from 'node:url';
import {createPrivateStreamer} from '../private-media.mjs';

// Fixed, original tour footage. It is never a saved rehearsal or an approval.
const stream=createPrivateStreamer();
const film={
  path:fileURLToPath(new URL('./miniature.mp4',import.meta.url)),
  size:1361345,digest:'c6e8d83d495b6dc865e67e8faa486c1b421403b5bfbc6bb57573983497864d72',
  type:'video/mp4',disposition:'inline; filename="One place at the pier.mp4"'
};

export const captions=`WEBVTT

00:00:00.000 --> 00:00:02.000
[Waves and clockwork. Paper rustles.]

00:00:02.000 --> 00:00:05.000
[Boat engine. A zip, then a soft thump.]

00:00:05.000 --> 00:00:06.500
[Silence]
`;

export function showMiniature(request,response,subtitles){
  if(subtitles)return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8'}).end(captions);
  return stream(request,response,film);
}

export async function miniatureSource(){
  await stream.verify(film);
  return {...film,filename:'camera.mp4',audio:true,frames:156};
}
