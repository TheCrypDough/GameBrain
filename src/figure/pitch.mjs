import {holdFor,twoPerformers} from '../workspace/screen.mjs';
import {choiceDirection} from './pitch-choice.mjs';
import {StudioError} from '../studio-fields.mjs';
import {openingStarts,positivePitch} from '../workspace/opening-crew.mjs';
import {isLens} from './stage-optics.mjs';
import {coverage,readStage,sets,lights,shot} from './stage.mjs';
import {stageStyles,stageProfile} from './stage-style.mjs';
import {moves,suits} from './recipe.mjs';
import {fittingOutfit} from './cast-fitting.mjs';
import {setCues,stageDirection,gazeObject} from './set-direction.mjs';
import {dressingRig,objectBounds} from './stage-furniture.mjs';
import * as T from 'three';

const finishes=[
  [/\b(?:anime|manga)\b/iu,'anime'],
  [/\b(?:stop[- ]?motion|clay\w*)\b/iu,'clay'],
  [/\b(?:cut[- ]?out|paper\w*)\b/iu,'cutout'],
  [/\b(?:comic\w*|halftone)\b/iu,'comic'],
  [/\b(?:ink|etching|noir)\b/iu,'ink'],
  [/\b(?:paint\w*|gouache|watercolou?r)\b/iu,'gouache'],
  [/\b(?:low[- ]?poly)\b/iu,'lowpoly'],
  [/\bpixel\w*\b/iu,'pixel'],
  [/\b(?:cartoons?|cel[- ]?shad\w*)\b/iu,'cartoon'],
  [/\b(?:(?:photo|hyper)?[- ]?realis\w*|lifelike|naturalistic)\b/iu,'realism'],
  [/\b(?:live[- ]?action|documentar\w*)\b/iu,'cinema'],
  [/\b(?:neon|futuris\w*|cyberpunk|sci[- ]?fi)\b/iu,'neon'],
  [/\b(?:3d|feature animat\w*|animated feature|pixar)\b/iu,'feature']
];
const action=[
  [/\b(?:jump\w*|leap\w*)\b/iu,'jump'],
  [/\b(?:run|runs|running|racing|sprint\w*|chase\w*|chasing)\b/iu,'run'],
  [/\b(?:walk\w*|stroll\w*|enter\w*)\b/iu,'walk'],
  [/\b(?:guard\w*|fight\w*|duel\w*)\b/iu,'guard'],
  [/\b(?:stand\w*|still|listening|quiet|silence)\b/iu,'still']
];
const match=(text,cues)=>cues.find(([rule])=>rule.test(text))?.[1];

// Frame the first pass with stock performers. The exact script, names,
// instructions and editor assignments remain outside the scene.
export function stageStart(idea,media,choice='1'){
  const crews=openingStarts(idea?.body,media);
  const crew=choice==='1'?crews[0]:crews.find(c=>c.stagePath==='film-stage?idea='+choice);
  if(!crew?.stage)throw new StudioError('Choose a film scene from this project’s idea.');
  return {...stageSetup(idea.body),
    review:'workspace?idea=1'+(crew.excerpt||crew.keepTeam?'':'&job='+crew.key),
    reviewLabel:crew.excerpt?'Choose pitch excerpt':'Review this crew'};
}

function isNight(text){
  return /\b(?:night|nightfall|nighttime|moonlit|moonlight|midnight|after dark|starlit|starry sky)\b/iu.test(text);
}

function setting(text){
  if(/\b(?:green[- ]?screen|chroma key)\b/iu.test(text))return 'key';
  if(/\b(?:courtyard|sun court|moonlit court|plaza|arcade)\b/iu.test(text))return isNight(text)?'nightcourt':'arcade';
  if(/\b(?:soundstage|stage floor|indoors?|studio(?! light\w*))\b/iu.test(text))return 'studio';
  if(/\brooftop\b/iu.test(text))return isNight(text)?'nightroof':'terrace';
}

// Unlike a fresh pitch, a reply should suggest only explicit changes.
// Take each line independently so two advisors can disagree on one control.
const directionCues={
  size:[[/\b(?:close[- ]?up|tight shot)\b/iu,'close'],[/\b(?:medium shot|waist[- ]up)\b/iu,'medium'],
    [/\bfull[- ]body\b/iu,'full'],[/\b(?:wide shot|room to move)\b/iu,'room']],
  height:[[/\b(?:low[- ]angle|worm.s eye)\b/iu,'low'],[/\b(?:high[- ]angle|bird.s eye)\b/iu,'high'],[/\beye[- ]level\b/iu,'eye']],
  move:[[/\b(?:locked|fixed camera|static shot|tripod)\b/iu,'fixed'],[/\b(?:push[- ]?in|dolly in)\b/iu,'in'],
    [/\b(?:pull[- ]back|dolly out)\b/iu,'out'],[/\b(?:arc|orbit) left\b/iu,'left'],[/\b(?:arc|orbit) right\b/iu,'right']],
  focus:[[/\bshallow (?:focus|depth of field)\b/iu,'shallow'],[/\bdeep focus\b/iu,'deep'],[/\bsoft background\b/iu,'soft']],
  style:finishes,
  light:[[/\b(?:blue hour|cool light\w*|moonlight)\b/iu,'frost'],[/\b(?:late sun|warm light\w*|golden hour)\b/iu,'amber'],
    [/\bstudio light\w*\b/iu,'atelier'],[/\bgraphic light\w*\b/iu,'graphic']]
};

function lensCues(text){
  const found=new Set();
  for(const match of text.matchAll(/(?:^|[^\d.\w-])(\d{2,3})[ -]?mm\b/giu)){
    if(isLens(+match[1])&&String(+match[1])===match[1])found.add(match[1]);
  }
  return [...found];
}

export function stageSuggestions(line){
  const text=positivePitch(line);
  const choices=[];
  for(const [key,cues] of Object.entries(directionCues)){
    for(const [rule,id] of cues)if(rule.test(text))choices.push([key,id]);
  }
  for(const mm of lensCues(text))choices.push(['lens',mm]);
  const set=setting(text);
  if(set)choices.push(['set',set]);
  return choices;
}

export function stageSetup(brief,context){
  const text=positivePitch(brief);
  const pair=twoPerformers(text);
  const plan=coverage(pair);
  if(/\b(?:portrait|vertical|9:16)\b/iu.test(text))plan.format='tall';
  const dark=isNight(text);
  const cues=setCues(brief),room=stageDirection(cues,[],context);
  const choice=choiceDirection(text,cues,context,room,pair,plan.gap);
  if(choice?.items)plan.dressing=choice.items;
  else if(room.items?.length)plan.dressing=room.items;
  plan.set=setting(text)??(room.layout?'studio':dark?'nightroof':'terrace');
  const night=dark||/\b(?:night\w*|neon|moon\w*|dusk|blue hour|twilight)\b/iu.test(text);
  const style=match(text,finishes);
  const hold=holdFor(text);
  if(style||hold){
    plan.style=stageProfile(style??'feature');
    if(!style)plan.style.mix=0;
    if(hold)plan.style.step=hold;
    if(/\b(?:rim light\w*|neon|luminous edges)\b/iu.test(text))plan.style.texture='rim';
    if(/\b(?:hatch\w*|crosshatch\w*)\b/iu.test(text))plan.style.texture='hatch';
  }
  plan.light=night?'frost':/\b(?:sun\w*|warm|golden hour)\b/iu.test(text)?'amber':
    ['comic','anime','cartoon','ink'].includes(style)?'graphic':plan.set==='studio'?'atelier':'amber';
  if(/\bback to back\b/iu.test(text))plan.marks='away';
  if(/\b(?:side by side|face forward)\b/iu.test(text))plan.marks='forward';
  const glance=/\b(?:glanc(?:e[sd]?|ing)|look(?:s|ing)? (?:around|over|towards?|at))\b/iu.test(text);
  const space=/\bnegative space\b/iu.test(text);
  const motion=match(text,action)??(glance||space||room.layout?'still':'greet');
  const body=['realism','cinema'].includes(style)?'study':style==='anime'?'line':style==='cartoon'?'compact':'story';
  const garment=match(text,[
    [/\bsolar armou?r\b/iu,'solar'],[/\bwing pilot suit\b/iu,'wing'],
    [/\btrail scout pack\b/iu,'trail'],[/\bpulse suit\b/iu,'pulse'],
    [/\brally jacket\b/iu,'rally'],[/\b(?:orbital|space) suit\b/iu,'orbit'],
    [/\btailored vest\b/iu,'tailor'],[/\bstreet knit\b/iu,'knit'],
    [/\b(?:cloaks?|capes?|mantles?)\b/iu,'mantle'],[/\b(?:scarves|scarfs?)\b/iu,'scarf'],
    [/\b(?:mariner|pea[- ]?coat|long coat|overcoat|trench[- ]?coat)s?\b/iu,'mariner']]);
  const a={body,motion,suit:garment??fittingOutfit(style)??'rally',face:motion==='still'?'scan':'listen'};
  const b=pair?{body,motion:motion==='greet'?'still':motion==='guard'?'guard':'greet',suit:'tailor',face:'nod'}:null;
  const single=/\b(?:one|1|single|continuous|unbroken)(?:[- ](?:continuous|unbroken))?(?:[- ]\d{1,2}[- ]?(?:s|sec|seconds?))?[- ](?:shot|take)\b/iu.test(text);
  const two=/\b(?:two|2) shots\b/iu.test(text);
  const close=match(text,directionCues.size)==='close';
  const moving=['walk','run','jump'].includes(motion);
  if(single)plan.shots=[shot(pair&&!close?'stage':'a',96)];
  else if(two)plan.shots=[plan.shots[0],plan.shots[2]];
  if(space&&!close&&!match(text,directionCues.size)){
    plan.shots[0].size='room';
    plan.shots[0].height='high';
  }
  if(moving)for(const s of plan.shots){s.size='full';s.lens=40;}
  if(close)Object.assign(plan.shots.at(-1),{view:pair&&!single?'b':'a',size:'close',lens:85,focus:'shallow'});
  const move=match(text,directionCues.move),height=match(text,directionCues.height);
  if(move==='fixed')for(const s of plan.shots)s.move=move;
  else if(move)plan.shots[0].move=move;
  if(height)plan.shots[0].height=height;
  const focal=lensCues(text),dolly=/\bdolly[- ]zoom\b/iu.test(text);
  const target=plan.shots.at(close||/\b(?:end|finish|final|last shot)\b/iu.test(text)?-1:0);
  const sweep=text.match(/(?:^|[^\d.\w-])([1-9]\d{1,2})(?:[ -]?mm)?\s*(?:to|→|–)\s*([1-9]\d{1,2})[ -]?mm\b/iu);
  if(dolly||/\bzoom\b/iu.test(text)&&sweep&&isLens(+sweep[1])&&isLens(+sweep[2])){
    if(!move)target.move='fixed';
    if(sweep&&isLens(+sweep[1])&&isLens(+sweep[2])){
      target.lens=+sweep[1];target.endLens=+sweep[2];
    }else if(dolly){
      target.endLens=focal.length===1?+focal[0]:85;
      target.lens=target.endLens>=50?35:85;
    }
    if(!dolly&&target.endLens)target.distanceLens=target.lens;
  }else if(focal.length===1)target.lens=+focal[0];
  const seconds=Number(text.match(/(?:^|[^\d.])(\d{1,2})[- ]?(?:s|sec|seconds?)\b/iu)?.[1]);
  const count=plan.shots.length;
  if(seconds>0&&seconds<=Math.min(24,count*10)){
    for(const s of plan.shots)s.frames=24*seconds/count;
  }
  plan.b.delay=pair&&count>1?plan.shots[0].frames:0;
  const mark=gazeObject(text,room);
  if(mark){
    const props=dressingRig(T);
    try{
      props.arrange([mark]);
      const point=objectBounds(T,props.group.children[0]).slice(0,3);
      const at=Math.floor(plan.shots[0].frames/2);
      plan.a.glance={point,at,span:plan.shots[0].frames<24?12:24};
    }finally{props.close();}
  }
  return {plan:readStage(plan,pair),a,b,
    labels:[pair?'Two stand-ins':'Solo stand-in',moves[motion][0],sets[plan.set],lights[plan.light],
      ...(garment?[suits[garment]]:[]),...(choice?[choice.label]:[]),
      ...(mark?['Glance · frame '+(plan.a.glance.at+1)]:[]),
      ...(room.warning?[room.warning]:plan.dressing?[(room.layout?room.notes[0]:'Set dressing')+' · '+plan.dressing.length]:[]),
      ...(style&&plan.set!=='key'?[stageStyles[style]]:[]),...(plan.style?[24/plan.style.step+' poses/s']:[])]};
}
