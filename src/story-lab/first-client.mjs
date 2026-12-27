import {pitchOpenings} from '../production/plan.mjs';
import {lookLimits} from './first-look.mjs';
import {connectOpening} from './first-desk.mjs';
import {filmDownload} from './first-download.mjs';

// These are suggested excerpts of the original pitch only. No other
// reading source, private direction or generated team reply enters here.
export function firstExcerpts(brief){
  let text=brief.trim();
  for(const lead of Object.values(pitchOpenings)){
    if(lead&&text.startsWith(lead+'\n\n')){
      text=text.slice(lead.length).trim();
      break;
    }
  }
  const pair=Array.from(new Intl.Segmenter('und',{granularity:'sentence'}).segment(text),
    item=>item.segment.trim()).filter(Boolean);
  let [opening='',clue='']=pair;
  if(!clue){
    const mid=text.length/2;
    const joins=Array.from(text.matchAll(/[,;:、，；：—]\s*/gu),m=>m.index+m[0].length)
      .filter(n=>n>0&&n<text.length);
    const cuts=joins.length?joins:Array.from(text.matchAll(/\s+/gu),m=>m.index);
    const cut=cuts.sort((a,b)=>Math.abs(a-mid)-Math.abs(b-mid)||a-b)[0];
    if(cut){
      opening=text.slice(0,cut).trim();
      clue=text.slice(cut).trim();
    }
  }
  // A long sentence remains available in the private reference. Never
  // silently cut part of a sentence or break a grapheme at the field limit.
  return {opening:opening.length<=lookLimits.opening?opening:'',
    clue:clue.length<=lookLimits.clue?clue:''};
}

async function blankDesk(form){
  const response=await fetch(new URL('./desk',form.action),{method:'POST',
    body:new URLSearchParams({kind:'opening'}),redirect:'error',cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('text/html'))
    throw new Error('Check the opening player.');
  return response.text();
}

export function openingDesk(root,canOpen){
  return connectOpening(root,canOpen,{blank:blankDesk,filmDownload,firstExcerpts});
}
