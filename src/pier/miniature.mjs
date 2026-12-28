import {defineMiniature} from '../manuscript/miniature.mjs';

export const captions=`WEBVTT

00:00:00.000 --> 00:00:02.000
[Waves and clockwork. Paper rustles.]

00:00:02.000 --> 00:00:05.000
[Boat engine. A zip, then a soft thump.]

00:00:05.000 --> 00:00:06.500
[Silence]
`;

export const pierFilm=defineMiniature({
  url:new URL('./miniature.mp4',import.meta.url),title:'One place at the pier',kind:'pier',frame:127,
  size:1361345,digest:'c6e8d83d495b6dc865e67e8faa486c1b421403b5bfbc6bb57573983497864d72',
  frames:156,captions,sound:'110',
  lesson:'Hear the crown and the boat, then cut to silence at the shoes.'
});

export const miniatureSource=pierFilm.source;
