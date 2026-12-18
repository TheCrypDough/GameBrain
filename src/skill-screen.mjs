import { options } from './skill-choices.mjs';
import { cutFrames, cutRate, splitCut, cutSupply, frameCount, supplyNote } from './skill-cut.mjs';

// Simple closed-material briefs. For a sequence with more shots, explicit
// timing, performance notes, a fixed order or another format, let the
// specialist use the full conversation.
const shortNumbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ');
const runtime=/\b([a-z]+|\d{1,2})[- ]seconds?\b/giu;
const limitation=/\b(?:only|approved|exactly two|no new|no added|without creating|without adding)\b/iu;
const portrait=/\b(?:vertical|portrait|9:16)\b/iu;
const teaser=/\b(?:trailer|teaser|short|clip|cut)\b/iu;
// Only time a plain request. Once the two labels, one runtime and simple
// exclusions are accounted for, any other direction needs a free reply.
const editWords=new Set(('a an the for my our i we have two 2 exactly using only these are include approved '+
  'shots clips sources cut plan pitch make give suggest me propose please can you '+
  'silent vertical portrait mystery teaser trailer short clip').split(' '));

function plainRequest(q) {
  const remaining=q.replace(runtime,' ')
    .replace(/\b9:16\b/gu,' ')
    .replace(/\bfor a mystery about (?:a |an |the )?(?:missing|lost|stolen) \p{L}+\b/giu,' ')
    .replace(/\b(?:without (?:creating|adding) |(?:with )?no (?:new |other |added )?)(?:footage|material|clips?|shots?)(?: or audio)?\b/giu,' ')
    .replace(/\b(?:no (?:spoilers?|ending|audio|sound)|do not reveal the answer)\b/giu,' ')
    .toLowerCase();
  return remaining.split(/[\s,.!?:]+/u).every(word=>!word || editWords.has(word));
}
const clean=s=>s.trim().replace(/^[“"]|[”"]$/gu,'');
function sources(q) {
  // Accept a supplied pair joined with “and”, or two full stop delimited
  // labels explicitly introduced as two shots. Do not create a new label.
  const pair=q.match(/\b(?:clips? are|shots? are|approved sources? (?:are|include)|using only|using exactly|i have|we have|only these two shots)\s*:?\s+([^!.?;\n:]{1,160})(?=[.!?]|$)/iu);
  const adjacent=q.match(/\b(?:two|2) (?:shots|clips)[^.!?]{0,65}[.:]\s+([^.!?:]+)\.\s+([^.!?:]+)\./iu);
  if(adjacent && pair && !/\b(?:we have|i have) (?:exactly )?(?:two|2) (?:shots|clips)\b/iu.test(pair[0]))return;
  const names=(adjacent?adjacent.slice(1):pair?.[1].split(/\s+and\s+/iu))?.map(clean);
  if (names?.length!==2 || names[0].toLowerCase()===names[1].toLowerCase()) return;
  if (names.some(s=>!s || s.length>72 || !/^\p{L}[\p{L}\p{M}\d '’-]*$/u.test(s) ||
      /\b(?:and|or|also|an? extra|make|new|no|give|show|create|do|two|both|shots|clips|plan|using|without|one more|add|approved|available|seconds?|start|choose|before|after|first|second|last|then|when|only|for|if|instead|unless|always|never|must|should|hold|pause|frame|cut|until|with(?:out)?|else|to|but)\b/iu.test(s))) return;
  const labels=adjacent?adjacent[0].slice(adjacent[0].indexOf(adjacent[1])):pair[1];
  if(!plainRequest(q.replace(labels,' ')))return;
  return names;
}

export function cutBrief(q) {
  if ((q.match(/\b(?:clips? are|shots? are|shots? include|approved sources?|(?:we|i) have|using only)\b/giu)??[]).length>1)return;
  if(!portrait.test(q) || !teaser.test(q) || !limitation.test(q) ||
    /[,./]\d|\d\s*[:/.-]\s*\d/u.test(q.replaceAll('9:16','')) || q.includes('+'))return;
  const spans=[...q.matchAll(runtime)];
  if (spans.length!==1 || /\b(?:twenty|thirty|forty|fifty|sixty|hundred)[ -][a-z]+[ -]seconds?\b/iu.test(q))return;
  const raw=spans[0][1].toLowerCase();
  const seconds=/^\d+$/u.test(raw)?Number(raw):shortNumbers.indexOf(raw);
  if (seconds<2 || seconds>60)return;
  const shots=sources(q);
  if (!shots) return;
  return {shots,seconds};
}


// The rehearsal offers an editable draft. Keep the supplied order if its
// whole format survives, and never send a still or its local filename.
export function retimeBrief(q) {
  const lines=q.split(/\r?\n/u);
  if(lines.length!==4 && lines.length!==5)return;
  const header=/^Review this silent vertical cut at 24 fps for ([1-9]\d?) seconds\.$/u.exec(lines[0]);
  const a=lines[1].match(/^First shot · (.{1,72})$/u)?.[1].trim();
  const b=lines[2].match(/^Second shot · (.{1,72})$/u)?.[1].trim();
  const move=/^The second shot begins at frame ([1-9]\d{0,3})\. Keep the order and use only these shots\. Suggest another timing and a phone test\.$/u.exec(lines[3]);
  if(!header || !move || !a || !b || a.toLowerCase()===b.toLowerCase())return;
  const seconds=Number(header[1]),cut=Number(move[1]);
  if(seconds<2 || seconds>60 || cut>=seconds*cutRate)return;
  const plan={seconds,shots:[a,b],cut};
  if(lines.length===4)return plan;
  const assets=/^Usable frames · first ([1-9]\d{0,5}), second ([1-9]\d{0,5})\. No repeats, holds or speed changes\.$/u.exec(lines[4]);
  if(assets)return {...plan,supply:[Number(assets[1]),Number(assets[2])]};
}

function suppliedCut({shots,seconds,cut,supply},checks){
  const {min,max,nearest,missing}=cutSupply(seconds,cut,...supply);
  const note=supplyNote(seconds,cut,...supply);
  if(missing){
    const actions={
      shorten:'Rehearse a shorter version that fits '+frameCount(supply[0]+supply[1])+'. Keep the same two shots in order.',
      source:'Keep the runtime and ask for at least '+frameCount(missing)+' of additional usable material from these two sources.'
    };
    return options({next:Object.keys(actions)},
      'The cut is too long for the available material. Choose whether to recommend a shorter cut or ask for longer sources. Never count a hold as extra footage.',
      ({next})=>'This cut cannot fit.\n'+note+'\n\n'+actions[next]+' Once it fits, play it on a phone to check both crops.');
  }
  // Clamp three rhythms to the legal interval. If the current cut is the
  // only plausible suggestion, try its closest legal neighbors first.
  const picks=new Map();
  for(const [key,position] of [
    ['nearest',nearest],['even',splitCut(seconds,'even')],['longerOpening',splitCut(seconds,'start')],
    ['longerEnding',splitCut(seconds,'end')],['earlier',cut-1],['later',cut+1]
  ]){
    const frame=Math.max(min,Math.min(max,position));
    if(frame!==cut && ![...picks.values()].includes(frame))picks.set(key,frame);
  }
  if(!picks.size)picks.set('unchanged',cut);
  const timings=[...picks].map(([k,n])=>k+' starts the second image at frame '+n).join('. ');
  return options({timing:[...picks.keys()],check:Object.keys(checks)},
    'Choose a change in rhythm from the available timings and a phone test. Keep the existing order. '+timings+'.',
    ({timing,check})=>{
      const {first,second,total}=cutFrames(seconds,picks.get(timing));
      const shift=first===cut?'No other timing fits.':'Move the cut '+frameCount(Math.abs(first-cut))+(first<cut?' earlier.':' later.');
      return shift+'\nSilent 9:16 proposal · '+seconds+' seconds at '+cutRate+' fps\nFrames 0–'+(first-1)+' · '+shots[0]+' ('+frameCount(first)+')\nFrames '+
        first+'–'+(total-1)+' · '+shots[1]+' ('+frameCount(second)+')\n\n'+
        'Usable source lengths · '+frameCount(supply[0])+' and '+frameCount(supply[1])+'. '+
        (Math.min(first,second)<cutRate?'One image lasts less than a second. Check that viewers can read it. ':'')+checks[check];
    });
}

function verticalCut({shots,seconds,cut,supply}) {
  const checks={
    recognition:'At phone size, pause on each side of the cut. Can a new viewer name both images?',
    mystery:'On a phone, stop after the cut and ask what the viewer now wants to know. Leave the answer out.',
    framing:'On a phone, compare both portrait crops with the originals. If an edge hides the point, move the crop or reject the cut.'
  };
  if(supply)return suppliedCut({shots,seconds,cut,supply},checks);
  const timing=['start','even','end'].filter(h=>splitCut(seconds,h)!==cut);
  const opening=cut?'Keep the supplied shot order. ':'Choose which of the two supplied images opens the teaser. ';
  return options({lead:cut?['first']:['first','second'],hold:timing,check:Object.keys(checks)},
    opening+'Choose start to linger on the opening image, end to linger on the second, or even to balance them. Pick a viewer check for recognition, mystery or framing. Studio keeps the wording, runtime and silence intact.',
    ({lead,hold,check})=>{
      const [a,b]=lead==='first'?shots:[...shots].reverse();
      const {first,second,total}=cutFrames(seconds,splitCut(seconds,hold));
      const reason=hold==='even'?'Try an even beat so the viewer has the same reading time on both images.':
        hold==='start'?'Let the opening image register, then cut away before the second gives too much away.':
          'Keep the opening brief and leave the viewer longer to read the second image.';
      const shift=cut?'Move the cut '+Math.abs(first-cut)+(Math.abs(first-cut)===1?' frame ':' frames ')+(first<cut?'earlier':'later')+'.\n':'';
      return shift+`Silent 9:16 proposal · ${seconds} seconds at ${cutRate} fps\nFrames 0–${first-1} · ${a} (${first} frames)\nFrames ${first}–${total-1} · ${b} (${second} frames)\n\nUse one straight cut. ${reason} Check each source has enough usable frames and that the subject stays in the portrait crop. If either fails, move the cut or ask for different approved material. ${checks[check]}`;
    });
}

// The speech needs the reserved space now. A lower-priority hint can use
// another region or wait, but players must still be able to read all of it.
function captions(q) {
  if(!/[?]|\b(?:test|give|fix|layout|suggest|help|resolve)\b/iu.test(q) || !/\b(?:subtitles?|captions?)\b/iu.test(q) ||
    !/\b(?:small|screen|mobile|portrait|phone|handheld|scale|font|text size|layout)\b/iu.test(q) ||
    !/\b(?:cover\w*|touch\w*|overlap\w*|hide\w*|hid\w*|sits? over|same (?:corner|space)|fight\w*|obscur\w*|crowd\w*|priority|clip\w*|can wait|in the way)\b/iu.test(q) ||
    /\b(?:critical|time[- ]sensitive|timed objective|emergency|always visible|must remain|mandatory|may not wait|never wait|never hide|cannot be hidden|may not be hidden|timer|cannot wait|can['’]t wait|life|danger|warning|alert|must stay|urgent|safety|required|pause|code|css|shader|voiceover|dialogue line|translate|locali[sz]e|minutes?)\b/iu.test(q))return;
  const item=q.match(/\b(?:quest tracker|map hint|crafting tip|objectives?|hints?|tips?|tooltips?|quest log|tutorial card|navigation prompt)\b/iu)?.[0];
  if(!item)return;
  const tests={
    translate:'Include an unbroken name. Read every word, then check both side edges for clipping.',
    sequence:'Trigger them during motion with two long captions back to back. The optional text should never flash between lines.',
    input:'Hold a movement control. Open and close the details with a second input. Verify focus returns and no extra action fires.'
  };
  const moves={
    defer:'Wait until the dialogue clears before presenting the optional text.',
    move:'Move the optional text to the opposite edge. If it still collides, wait until the speech clears.'
  };
  const move=/\b(?:room for only|fill the width|no room|can wait)\b/iu.test(q)?['defer']:Object.keys(moves);
  const checks=/\b(?:controller|input|focus|keyboard|gamepad)\b/iu.test(q)?['input']:
    /\b(?:keeps? (?:coming|arriving)|back[- ]to[- ]back|repeated|consecutive)\b/iu.test(q)?['sequence']:
      /\b(?:long (?:word|\w+ name|name)|unbroken|every character|translation)\b/iu.test(q)?['translate']:Object.keys(tests);
  return options({layout:move,check:checks},
    'The optional hint can move or wait. Preserve time-limited speech and urgent controls. Choose whether to relocate it or defer it. Pick a check for translation length (translate), repeated speech (sequence), or control focus (input).',
    ({layout,check})=>'Give the full caption its own space at the chosen size. Keep urgent controls reachable. If the '+item.toLowerCase()+' can wait, keep it out of that space. '+
      moves[layout]+' Let the player open the full wording from a details control. Never open it automatically.\n\n'+
      'At maximum text size on the smallest supported screen, trigger both together with the longest translated text. '+tests[check]+' Any missing caption text fails the test.');
}

export function screenReview(roleId,q,{limit,brief,guides,decisions}={}) {
  if(limit || brief || guides?.length || decisions?.length || q.length>640 ||
    /\b(?:above|earlier|previous|project|canvas|examples?|guide|links?|sources for|json|markdown|write a script|code|line by line|bullets?|words?|sentences?|(?:reply|answer|write) in (?:French|Spanish|Italian|German|Japanese|Portuguese))\b|https?:|[<>{}`=]/iu.test(q))return;
  if(roleId==='trailer-and-shorts-producer'){
    const brief=retimeBrief(q)??cutBrief(q);
    if(brief)return {...verticalCut(brief),omitProject:true};
  }
  if(roleId==='menu-and-hud-specialist')return captions(q);
}
