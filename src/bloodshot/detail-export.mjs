import {offlineStyle,playerBody,playerProgram} from './detail-player.mjs';
import {printBody,printStyle,printProgram} from './surface-player.mjs';

export function detailMovie(track,points,copy){
  const {fps,first,width,height,frames,mark,digest,roi}=track;
  return {
    format:'gamebrain-detail-v1',fps,first,frames,width,height,mark,roi,
    sha256:digest,origin:'top-left',units:'pixel',endExclusive:first+frames,points,
    ...(copy?{copy}:{})
  };
}

export function portableScene(data,movie,hash){
  const print=data.format==='gamebrain-printed-v1';
  const values=JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
  if(!/^[A-Za-z0-9+/]+={0,2}$/u.test(movie)||![hash.code,hash.style].every(s=>/^[A-Za-z0-9+/]{43}=$/u.test(s)))
    throw Error('Reopen the saved edit to load the playable scene tools.');
  return new Blob([`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; media-src data:; script-src 'sha256-${hash.code}'; style-src 'sha256-${hash.style}'">
<title>GameBrain · Playable detail</title><style>${offlineStyle}${print?printStyle:''}</style>
<header>GameBrain <small>Playable scene</small></header>
<main>${print?printBody:playerBody}<noscript>Enable JavaScript to play this private scene.</noscript></main>
<script id="positions" type="application/json">${values}</script>
<script id="movie" type="text/plain">data:video/mp4;base64,`,movie,
`</script><script>${print?printProgram():playerProgram()}</script></html>`],{type:'text/html;charset=utf-8'});
}
