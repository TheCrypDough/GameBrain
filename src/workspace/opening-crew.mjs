import {genres,genreRoles} from './genre-teams.mjs';
import {formatHints,positivePitch,shotIntent,sceneHandoff} from './screen.mjs';
export {positivePitch} from './screen.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit,pitchSuggestion} from './suggest.mjs';
import {pictureKinds,separatePieces,suggestOutputs} from '../production/plan.mjs';
import {startingFormat} from './paths.mjs';
import {destinations} from './directory.mjs';
import {technicalStarts} from './technical-crews.mjs';

const projectTypes={mmo:'online',ar:'spatial',vr:'spatial',interactive:'play',ad:'campaign',
  trailer:'campaign',book:'fiction',animation:'cel',feature:'staging',stopmotion:'miniature',adaptation:'adaptation'};
const play=[
  [/\b(?:life sim\w*|household sim\w*|sims[- ]style|simulated lives)\b/iu,'life'],
  [/\b(?:side[- ]?scroller\w*|platformer\w*|platform game)\b/iu,'scroll'],
  [/\b(?:stealth|infiltration)\b/iu,'stealth'],
  [/\b(?:first[- ]person shooter|fps game|shooter)\b/iu,'shooter'],
  [/\b(?:mmorpg|multiplayer|mmo)\b/iu,'online'],
  [/\b(?:rpg|role[- ]?playing|branching quest)\b/iu,'quest'],
  [/\b(?:voxel\w*)\b/iu,'voxel'],
  [/\b(?:combat|action battle|boss fight)\b/iu,'combat'],
  [/\b(?:adventure game|story[- ]driven adventure)\b/iu,'quest']
];
const starts={
  ...Object.fromEntries([...genreRoles.keys()].map(key=>[key,['Try the rules','workspace/challenge?genre='+key]])),
  launch:['Find your first audience','production/audience'],
  quest:['Open RPG quest','Try declining an offer, return twice and check that you receive only one reward.'],
  voxel:['Open voxel island','Change a block where four chunks meet, then walk the island and save your edit.'],
  life:['Open household','Try a missed meeting. See who changes plans and why.'],
  shooter:['Open first-person course','Light one beacon, adjust the aim and play again.'],
  stealth:['Open stealth level','Walk across a patrol route, then try the same path quietly.'],
  scroll:['Open platformer','Try the first gap. Adjust jump height and try it again.'],
  combat:['Open encounter','encounters'], board:['Open storyboards','content/storyboards'],
  drape:['Open Performance Studio','actors'],animate:['Open Performance Studio','actors'],coverage:['Open Film stage','film-stage'],
  play:['Open playable film','content/playable-film'],cel:['Open Cel Studio','cels'],duet:['Open Cel Studio','cels'],
  miniature:['Open Light table','content/frames/animate'],
  takeover:['Open Film stage','film-stage'],lore:['Open Story Lab','story-lab'],
  adaptation:['Open production plan','production'],staging:['Open Film stage','film-stage'],
  characters:['Open characters','characters'],direction:['Open Look Studio','look']
};
const levels=new Set(['quest','voxel','life','shooter','scroll','stealth']);

// Keep the usual level priority for mixed pitches, but respect a more
// specific earlier phrase such as "tactical RPG" or "turn based combat".
function gameGenre(source){
  const level=play.find(([match])=>match.test(source));
  let first=level?source.search(level[0]):Infinity,key=level?.[1];
  for(const [pattern,team] of genres){
    const at=source.search(pattern);
    if(at>=0&&at<first){first=at;key=team.key;}
  }
  return key;
}
export function preferredLevel(text){
  return gameGenre(formatHints(positivePitch(text)));
}

export function levelDoor(text){
  const key=preferredLevel(text);
  if(genreRoles.has(key))return ['/'+starts[key][1],labels[key]];
  if(key==='combat')return ['/encounters','Encounter Studio'];
  if(levels.has(key))return [key==='scroll'?'/levels':'/levels?genre='+key,starts[key][0].replace(/^Open /u,'')];
}

// A pitch can name several different productions. Offer a first crew per
// medium, and a way to connect them. The choice only changes the preview.
const gameKinds=['game','ar','vr','mmo'];
const labels={racing:'Racing',puzzle:'Puzzle',tactics:'Tactics',survival:'Survival',squad:'Strategy',runmap:'Roguelike',
  design:'Game',scroll:'Platformer',quest:'RPG',online:'Online game',spatial:'XR',
  shooter:'Shooter',combat:'Combat',life:'Life sim',voxel:'Voxel',stealth:'Stealth',
  board:'Film',staging:'3D film',cel:'Animation',duet:'Drawn duet',miniature:'Stop motion',
  takeover:'Playable scene',play:'Playable film',fiction:'Book',lore:'Shared world',
  adaptation:'Adaptation',trailer:'Trailer',campaign:'Campaign',launch:'Marketing'};

export function openingCrew(brief,media){
  return openingStarts(brief,media)[0]??null;
}

export function openingStarts(brief,media){
  if(typeof brief!=='string'||!brief.trim()||brief.length>1600)return [];
  try{
    const inferred=pitchSuggestion(brief,media,null);
    const positive=positivePitch(brief);
    const formats=formatHints(positive);
    const format=startingFormat(formats,'other');
    const outputs=suggestOutputs(formats,media).map(v=>v.kind);
    const pair=outputs.some(k=>pictureKinds.includes(k))&&outputs.some(k=>gameKinds.includes(k));
    const genre=format==='film'&&!pair?null:gameGenre(formats);
    const duet=/\b(?:two|2) (?:animated |anime |cartoon |drawn )?(?:characters|actors|performers)\b/iu.test(positive);
    const firstJob=kind=>kind==='game'?genre??'design':kind==='film'?'board':
      kind==='animation'&&duet?'duet':kind==='trailer'?'trailer':projectTypes[kind];
    const animated=/\b(?:3d (?:cartoon|anime|animat\w*)|animated feature|feature animation)\b/iu.test(positive)?'staging':
      /\b(?:2d animat\w*|hand.drawn|cel animat\w*)\b/iu.test(positive)?'cel':null;
    const screen=['other','series','short','film','feature','animation'].includes(format);
    const subject=positive.split(/[.!?\n]/u)[0];
    const technical=/\b(?:deploy|export|package|publish|release|submit|port|debug|fix|troubleshoot|optimi[sz]e|test|compile)\b/iu.test(subject)&&
      !/\b(?:make|create|design|prototype|build)\b/iu.test(subject);
    const separate=separatePieces(brief);
    const across=!separate&&outputs.includes('book')?'adaptation':
      !separate&&/\b(?:playable (?:opening|scene|intro|sequence|film)|hand (?:over )?control|(?:give|return) control|take(?:s)? over|step into (?:the )?(?:film|movie))\b/iu.test(positive)?'takeover':
      !separate&&/\b(?:same|one|shared) (?:world|universe|setting)\b/iu.test(positive)?'lore':null;
    const movie=format==='interactive'&&outputs.length===1;
    const intent=technical?null:pair?across??firstJob(outputs[0]):
      movie&&sceneHandoff(positive)?'takeover':
      format==='animation'&&duet?'duet':
      ['interactive','adaptation','ad','trailer','book','stopmotion'].includes(format)?projectTypes[format]:
      genre??(screen?animated:null)??projectTypes[format]??(/^\s*(?:a |an |my )?(?:story|tale|novel)\b/iu.test(positive)?'fiction':null);
    const ranked=formats!==brief?pitchSuggestion(formats,media,null):inferred;
    const editing=shotIntent(formats);
    const preferred=(!pair&&['cut','soundpost','grade'].includes(editing)?editing:intent)??ranked.key;
    const gameTeam=genreRoles.has(preferred)||play.some(([,key])=>key===preferred)||['quest','systems','design'].includes(preferred);
    const key=format==='film'&&(gameTeam||preferred==='spark'&&!technical)?'board':preferred;
    // Keep an explicit task and the existing long-pitch excerpt step intact.
    const excerpt=brief.length>briefLimit;
    const options=!technical&&!excerpt&&outputs.length>1&&labels[key]?
      [...outputs.map(firstJob),...(pair&&!separate?['takeover']:[])]:[];
    // Walking onto a set and assembling branches from clips are both
    // valid starts. Keep dedicated editing tasks and long excerpts intact.
    if(movie&&!technical&&!excerpt&&['takeover','play'].includes(key))options.push('takeover','play');
    const choices=[...new Set([key,...options.filter(Boolean)])].slice(0,5);
    // Distribution is a separate team, even when the creative pitch already
    // filled every format slot. Keep a film or game in reach for a launch.
    const market=/\b(?:marketing|market (?:it|this|my|our|the|to)|promote (?:it|this|my|our|the)|(?:build|grow|reach|find) (?:an?|my|our|the) audience|launch (?:campaign|strategy|plan)|get (?:it|this|my .+?) noticed)\b/iu.test(positive);
    if(!excerpt&&market){
      if(!choices.includes('launch'))choices.push('launch');
      if(key==='launch'&&!technical){
        for(const kind of outputs){
          const job=firstJob(kind);
          if(job&&!choices.includes(job)&&choices.length<6)choices.push(job);
        }
      }
    }
    const tools=destinations(media,false);
    const promotion=outputs.includes('trailer')?['trailer','campaign']:[];
    const crews=[];
    for(const choice of choices){
      const chosen=choice===key&&choice===inferred.key?inferred:pitchSuggestion(brief,media,choice);
      const primary=chosen.jobs.length?chosen:choice===key?inferred:null;
      if(!primary?.jobs.length||crews.some(c=>c.key===primary.key))continue;
      const work=workflows.get(primary.key);
      const extras=[...new Set([ranked.key,...ranked.requested,...promotion])].filter(k=>k!==primary.key&&
        !(movie&&['adaptation','sprites'].includes(k)&&!outputs.includes('book')&&!/\bsprites?\b/iu.test(formats))&&
        workflows.has(k)&&!primary.omitted.includes(k)&&!(k==='adaptation'&&(separate||pair&&!outputs.includes('book')))).slice(0,3);
      const tool=tools.find(v=>v.path===work.tool);
      const [open,path]=editing===primary.key&&['grade','soundpost','cut'].includes(editing)?
        ['Open Content Studio','content']:Object.hasOwn(starts,primary.key)?starts[primary.key]:
        tool?['Open '+tool.name,tool.path]:primary.key==='design'?['Try the opening','story-lab/moment#opening']:['Open workspace','workspace'];
      const level=levels.has(primary.key);
      const stage=path==='film-stage'||(!level&&primary.key!=='launch'&&(format==='film'||(screen&&['board','cel','animate','miniature','realism','draw'].includes(primary.key))||primary.key==='campaign'));
      const stagePath='film-stage?idea='+(crews.length?primary.key:'1');
      crews.push({
        key:primary.key,label:labels[primary.key]??'First step',title:work.title,goal:work.goal,lead:findSpecialist(primary.lead).name,leadId:primary.lead,
        members:primary.jobs.map(([id,job])=>({id,name:findSpecialist(id).name,job})),extras,
        check:level?path:work.test,open:movie&&choice==='takeover'?'Stage a playable scene':movie&&choice==='play'?'Branch existing clips':open,path:genreRoles.has(primary.key)?path+'&idea=1':level?'levels?idea=1':path==='film-stage'?stagePath:['cel','duet'].includes(primary.key)?path+'?idea=1':path,
        level,stage,stagePath,keepTeam:primary===inferred,excerpt
      });
    }
    return crews;
  }catch(error){
    if(error instanceof StudioError)return [];
    throw error;
  }
}

export function crewPreview(brief,media,base,e,draftId){
  const crews=openingStarts(brief,media);
  if(!crews.length)return '';
  const checks=draftId?technicalStarts(brief,media,crews):[];
  const options={draftId,checks};
  if(crews.length===1)return suggestion(crews[0],base,e,options);
  const [current,...more]=crews;
  const show=crew=>suggestion({...crew,compare:true,extras:crew.extras.filter(key=>!crews.some(c=>c.key===key))},base,e,options);
  return `<div class="idea-choices" data-idea-choices>
    <div role="group" aria-label="Where to start" hidden><span>Crew for</span>
      ${crews.map(c=>`<button type="button" aria-pressed="${c===current}" data-idea-start="${e(c.key)}">${e(c.label)}</button>`).join('')}
    </div>
    <div data-idea-current aria-live="polite" aria-atomic="true">${show(current)}</div>
    ${more.map(c=>`<template data-idea-option="${e(c.key)}">${show(c)}</template>`).join('')}
  </div>`;
}

function suggestion(crew,base,e,{draftId,checks}){
  const draft=key=>base+'/canvas#draft/'+draftId+'/'+encodeURIComponent(key);
  const link=key=>base+'/workspace?idea=1'+(crew.excerpt||crew.keepTeam&&key===crew.key?'':'&amp;job='+encodeURIComponent(key));
  return `<section class="idea-starting" data-idea-team aria-label="Local crew suggestion">
    <div>
      ${crew.compare?'':'<small>Suggested first step · Local</small>'}
      <h2>${e(crew.title)}</h2>
      <p>${e(crew.compare?crew.goal:crew.check)}</p>
      <details>
        <summary>${e(crew.lead)} and ${crew.members.length} ${crew.members.length===1?'specialist':'specialists'}</summary>
        ${crew.compare?`<p><strong>First check</strong> · ${e(crew.check)}</p>`:''}
        <ul>${crew.members.map(({name,job})=>`<li><strong>${e(name)}</strong> ${e(job)}</li>`).join('')}</ul>
      </details>
    </div>
    <div class="idea-first-actions">
      <a class="action" data-idea-crew href="${link(crew.key)}">${crew.excerpt?'Choose a pitch excerpt':'Review this crew'} →</a>
      ${draftId&&!crew.excerpt?`<a data-idea-chat href="${e(draft(crew.key))}">Draft on Canvas</a>`:''}
      <a data-idea-editor href="${base}/${e(crew.path)}">${e(crew.open)}</a>
      ${crew.stage&&crew.path!==crew.stagePath?`<a data-idea-stage href="${base}/${e(crew.stagePath)}">Block a scene in 3D</a>`:''}
      <a data-idea-lineup href="${base}/workspace/lineups?idea=1">Plan the full team</a>
      <small>${crew.excerpt?'Select what to share first.':'Nothing has been sent.'}</small>
    </div>
    ${(crew.extras.length||checks.length)&&!crew.excerpt?`<nav aria-label="Other crews"><span>Related crews</span>
      ${checks.map(c=>`<a data-idea-targets href="${e(draft(c.key))}">Check ${e(c.title)}</a>`).join('')}
      ${crew.extras.map(key=>`<a href="${link(key)}">${e(workflows.get(key).title)}</a>`).join('')}</nav>`:''}
  </section>`;
}
