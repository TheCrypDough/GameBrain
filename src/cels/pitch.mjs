import {openingStarts,positivePitch} from '../workspace/opening-crew.mjs';
import {holdFor} from '../workspace/screen.mjs';
import {StudioError} from '../studio-fields.mjs';

export function drawnStart(idea,media){
  const crew=openingStarts(idea?.body,media).find(c=>['cel','duet'].includes(c.key));
  if(!crew)throw new StudioError('Start a drawing from an animation idea.');
  return {...drawnSetup(idea.body),review:'workspace?idea=1'+(crew.excerpt||crew.keepTeam?'':'&job='+crew.key),excerpt:crew.excerpt};
}
export function drawnSetup(brief,classic=false){
  const text=positivePitch(brief);
  const kind=/\b(?:run\w*|sprint\w*|chase\w*|dash\w*)\b/iu.test(text)?'dash':
    /\b(?:look\w*|turn\w*|listen\w*|search\w*|glanc\w*|scan\w*)\b/iu.test(text)?'turn':
    /\b(?:wav\w*|hello|hi|greet\w*|goodbye)\b/iu.test(text)?'wave':'jump';
  const theme=/\b(?:neon|cyberpunk|futuris\w*|violet)\b/iu.test(text)?'plum':
    /\b(?:black and white|ink|pencil|monochrome|sketch\w*)\b/iu.test(text)?'ink':
    /\b(?:forest\w*|garden\w*|trees|green|jungle\w*)\b/iu.test(text)?'moss':
    /\b(?:night\w*|twilight|midnight|moonlit|moonlight|after dark|starlit|blue hour|anime|dusk)\b/iu.test(text)?'night':'sun';
  const size=/\bsprite\w*\b/iu.test(text)?'sprite':/\b(?:vertical|portrait|9:16)\b/iu.test(text)?'portrait':
    /\b(?:square|1:1)\b/iu.test(text)?'square':/\b(?:cinemascope|ultrawide)\b/iu.test(text)?'scope':'wide';
  const scenery=size!=='sprite'&&!/\btransparent\b/iu.test(text)&&!/\b(?:no|without)(?: a)? (?:backdrop|background|scenery)\b/iu.test(brief);
  const place=!classic&&scenery&&(
    /\b(?:cathedrals?|abbeys?|cloisters?|gothic (?:ruins?|arches?)|ruined (?:church|temple|castle))\b/iu.test(text)?'ruins':
    /\b(?:lighthouses?|bays?|coasts?|coastlines?|harbou?rs?|seaside|shorelines?|seashores?)\b/iu.test(text)?'bay':
    /\b(?:space stations?|orbital stations?|outer space|starships?|spaceships?|in orbit)\b/iu.test(text)?'orbit':
    /\b(?:forests?|groves?|woodlands?|woods|jungles?)\b/iu.test(text)?'grove':null);
  const dawn=place&&theme==='night'&&/\b(?:dawn|sunrise|daybreak|early morning)\b/iu.test(text);
  return {kind,theme:dawn?'sun':theme,size,scenery,step:holdFor(text)??2,...(place&&{place})};
}
