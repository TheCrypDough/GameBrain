import {defineMiniature} from '../manuscript/miniature.mjs';

export const captions=`WEBVTT

00:00:00.000 --> 00:00:01.500
[Clocks tick at different speeds.]

00:00:01.500 --> 00:00:03.000
[Two clicks. The ticking stops.]

00:00:03.000 --> 00:00:04.750
[Water laps below the window.]

00:00:04.750 --> 00:00:07.000
[A ferry bell rings once.]

00:00:07.000 --> 00:00:08.083
[A sleeve brushes past. The key creaks.]

00:00:08.083 --> 00:00:09.500
[Brass scrapes against a ring.]
`;

export const clockFilm=defineMiniature({
  url:new URL('./miniature.mp4',import.meta.url),title:'One turn',kind:'clock',frame:199,
  size:5631283,digest:'642d5500061f6ce6a11d1e9b1cd5c00db6f61fcc32051bb6f2012763ee388d6a',
  frames:228,captions,sound:'111',
  lesson:'Let the ticking stop. Listen for the bell and the key turning against her grip.'
});
