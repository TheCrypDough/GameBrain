import {localArchive} from './local-archive.mjs';
import {playerStyle} from './detail-player.mjs';
import {printBody,printStyle,playPrint} from './surface-player.mjs';
import {choiceStyle,filmPanel} from '../film-pack/choice-body.mjs';
import {choiceCode} from '../film-pack/choice-install.mjs';
import {mediaURL,portableMediaLimit} from '../film-pack/portable-player.mjs';
import {playChoice} from '../film-pack/choice-player.mjs';
import {crossing} from '../film-pack/crossing.mjs';
import {pathBody,pathStyle,playCrossing} from '../film-pack/play-crossing.mjs';

function gameData(data,opening,found,missed){
  const {copy,hits,width,height,fps,sound}=data;
  return {version:2,format:'gamebrain-printed-v1',fps,width,height,sound,copy,hits,
    opening:{event:'Opening',...opening},found:{event:'Found',...found},missed:{event:'Passed',...missed}};
}

// Rehearse in the current Studio dialog. Stay in its focus boundary so
// phone controls, the Guide and the creator’s exact draft remain available.
export function rehearseGame(get,data,url){
  const screen=get('game-play'),scene=get('game-scene'),panel=get('game'),dialog=get('film');
  const card=gameData(data,{url},data.endings?.found,data.endings?.missed);
  screen.innerHTML=pathBody;
  screen.hidden=false;
  scene.hidden=true;
  let round,pending;
  function cancel(e){
    if(!round)return;
    e.preventDefault();e.stopImmediatePropagation();
    round.cancel();
  }
  function play(){
    if(pending)return pending;
    screen.hidden=true;
    scene.innerHTML=filmPanel(printBody);
    scene.hidden=false;
    dialog.scrollTop=0;
    round=playChoice(scene,card,playPrint);
    scene.focus({preventScroll:true});
    pending=round.done.finally(()=>{
      if(!round)return;
      scene.replaceChildren();scene.hidden=true;
      screen.hidden=false;
      dialog.scrollTop=0;
      round=pending=null;
    });
    return pending;
  }
  const stop=playCrossing(screen,{play,prompt:data.copy.prompt,outcomes:data.copy},crossing);
  dialog.addEventListener('cancel',cancel,true);
  panel.querySelector('[data-crossing-open]').focus({preventScroll:true});
  return ()=>{
    dialog.removeEventListener('cancel',cancel,true);
    stop();
    round?.cancel();round=null;
    screen.replaceChildren();scene.replaceChildren();
  };
}

const body=`<body><header>GameBrain <span>Playable film</span></header>
<main>${pathBody}</main>
<noscript>Enable JavaScript to play this browser game.</noscript>`;
const sample=`<!doctype html><html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' file:; style-src 'self' file: 'unsafe-inline'; media-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>The crossing · GameBrain</title><link rel="stylesheet" href="crossing.css"></head>
${body}
<script src="GameBrainFilm/choice.js"></script>
<script src="crossing.js"></script></body></html>`;

const sheet=`:root{color-scheme:dark;background:#0e171c;color:#fcf8ea;font:1rem/1.5 system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0 auto;max-width:67rem;padding:clamp(.95rem,3vw,2rem);min-height:100svh;display:flex;flex-direction:column}
body:has(dialog[open]){overflow:hidden}
header{display:flex;gap:.75rem;justify-content:space-between;align-items:center;font-weight:700;border-bottom:1px solid #3b5258;padding-bottom:.7rem}
header span{color:#b0cdca;font-weight:450}
main{margin:auto 0;padding:clamp(1rem,4vh,2rem) 0}
`+pathStyle;

const instructions=`# Let the movie change your game

Extract this folder and open **index.html**. Play the scene and answer or wait. An answer opens the bridge. Passing opens the river path. Hold an arrow or A/D to cross. Play again to try the other route. If the browser limits file playback, serve this folder from your local development server.

## Use in a browser or Three.js game

Copy **GameBrainFilm** as one folder. Load its classic script after your document body exists.

    <script src="GameBrainFilm/choice.js"></script>

Call play once from a player action. Supply your own pause, resume and apply functions. Stop input listeners, clear held keys and release pointer lock before opening the movie.

    async function takeTurn() {
      const film = window.GameBrainChoice;
      if (film.active) return;
      pauseWorld();
      try {
        const {choice, event, reason} = await film.play();
        if (choice) applyChoice(choice, event, reason);
      } finally {
        resumeWorld();
      }
    }

The promise resolves with choice **found** and event **Found** when the player answers, or **missed** and **Passed** when they wait or pass. An exit or failed opening before the decision returns null for both. Once decided, even skipping or closing the ending keeps the choice. The reason can be **ended**, **skipped**, **cancelled** or **error**. A text-only result waits for Continue. A second call during the same movie returns the same promise. Apply a result from one place.

The sample in crossing.js demonstrates pausing and returning control. Replace that scene with your own game. GameBrainChoice.prompt and GameBrainChoice.poster let you preview the opening. Serve the files together. If your host restricts injected styles, load GameBrainFilm/choice.css in your page.

## Other players

GameBrainFilm/choice.json contains the exact words, event bindings, relative media names and target pixels. The standalone script embeds the same data for offline use. Re-export to change it. Files in this folder are for the audience. Review both branches and any sound before sharing.

For a displayed opening frame at time t in seconds, clamp floor((t + 0.000001) * fps) between zero and hits.length - 1. Each entry is null or a rectangle in the original picture with a base64 bitset. Ignore letterboxing and convert to integer picture pixels from the top left. Subtract x and y, reject outside w by h and use index = row * w + column. Test byte index >> 3 with bit 1 << (index & 7). There is no row padding. A transparent, covered or missing pixel has no target. The accessible action is available only on a frame with a non-null entry.
`;

function playScript(){
  return ('('+playCrossing.toString()+')(document.querySelector("main"),window.GameBrainChoice,'+
    crossing.toString()+');\n').replaceAll('\r\n','\n');
}

// Keep the saved page self-contained. Its CSP admits the exact shipped
// code and styles. Clips enter inert data blocks, never executable markup.
async function portable(card,css,clips,signal,progress){
  const total=Object.values(clips).reduce((n,b)=>n+b.size,0);
  if(total>portableMediaLimit)throw new RangeError();
  const script=choiceCode(card,filmPanel(printBody),'',playPrint,mediaURL)+playScript();
  const style=(sheet+css).replaceAll('\r\n','\n');
  if(/<\/script/iu.test(script))throw Error();
  async function hash(value){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  const policy=`default-src 'none'; media-src blob:; style-src 'sha256-${await hash(style)}'; script-src 'sha256-${await hash(script)}'; base-uri 'none'; form-action 'none'`;
  const parts=[`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>The crossing · GameBrain</title><style>${style}</style></head>${body}`];
  const stride=3*262144;
  let bytes=0;
  for(const [file,clip] of Object.entries(clips)){
    parts.push(`<script type="application/octet-stream" data-media="${file}">`);
    for(let i=0;i<clip.size;i+=stride){
      signal.throwIfAborted();
      const data=new Uint8Array(await clip.slice(i,i+stride).arrayBuffer());
      let text='';
      for(let at=0;at<data.length;at+=8192)text+=String.fromCharCode(...data.subarray(at,at+8192));
      parts.push(btoa(text));
      bytes+=data.length;
      progress(Math.round(100*bytes/total));
    }
    parts.push('</script>');
  }
  signal.throwIfAborted();
  return new Blob([...parts,'<script>',script,'</script></body></html>'],{type:'text/html'});
}

export async function gameArchive(data,opening,endings,signal,progress,single=false){
  const entry=key=>endings[key]?{file:key==='found'?'answer.mp4':'pass.mp4'}:{};
  const card=gameData(data,{file:'printed.mp4'},entry('found'),entry('missed'));
  const css=playerStyle+printStyle+choiceStyle;
  const clips={'printed.mp4':opening};
  for(const key of ['found','missed'])if(endings[key])clips[card[key].file]=endings[key].blob;
  if(single)return portable(card,css,clips,signal,progress);
  const script=choiceCode(card,filmPanel(printBody),css,playPrint);
  signal.throwIfAborted();
  const files={
    'README.md':instructions,'index.html':sample,'crossing.css':sheet,'crossing.js':playScript(),
    'GameBrainFilm/choice.js':new Blob([script]),'GameBrainFilm/choice.css':css,
    'GameBrainFilm/choice.json':new Blob([JSON.stringify(card)])
  };
  for(const [file,blob] of Object.entries(clips))files['GameBrainFilm/'+file]=blob;
  return localArchive(files,signal,progress);
}
