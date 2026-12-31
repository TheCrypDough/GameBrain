import {formatHints,positivePitch,shotIntent} from './screen.mjs';
export {positivePitch} from './screen.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {workflows} from './workflows.mjs';
import {briefLimit,pitchSuggestion} from './suggest.mjs';
import {pictureKinds,suggestOutputs} from '../production/plan.mjs';
import {startingFormat} from './paths.mjs';
import {destinations} from './directory.mjs';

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
  [/\b(?:combat|action battle|boss fight)\b/iu,'combat']
];
const starts={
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
  adaptation:['Open production plan','production'],staging:['Open Film stage','film-stage'],
  characters:['Open characters','characters'],direction:['Open Look Studio','look']
};
const levels=new Set(['quest','voxel','life','shooter','scroll','stealth']);

export function preferredLevel(text){
  const source=formatHints(positivePitch(text));
  return play.find(([match])=>match.test(source))?.[1];
}

export function levelDoor(text){
  const key=preferredLevel(text);
  if(key==='combat')return ['/encounters','Encounter Studio'];
  if(levels.has(key))return [key==='scroll'?'/levels':'/levels?genre='+key,starts[key][0].replace(/^Open /u,'')];
}

// A first experiment is local advice. Keep a requested platform or engine
// accessible when a genre gives the creator a more useful place to begin.
export function openingCrew(brief,media){
  if(typeof brief!=='string'||!brief.trim()||brief.length>1600)return null;
  try{
    const inferred=pitchSuggestion(brief,media,null);
    // Explicit exclusions are poor hints about the experience to build.
    // Drop those clauses for ranking only. The request stays verbatim.
    const positive=positivePitch(brief);
    const formats=formatHints(positive);
    const format=startingFormat(formats,'other');
    const outputs=suggestOutputs(formats,media).map(v=>v.kind);
    const pair=outputs.some(k=>pictureKinds.includes(k))&&outputs.some(k=>['game','mmo','ar','vr'].includes(k));
    const genre=format==='film'?null:play.find(([match])=>match.test(formats))?.[1];
    const animated=/\b(?:3d (?:cartoon|anime|animat\w*)|animated feature|feature animation)\b/iu.test(positive)?'staging':
      /\b(?:2d animat\w*|hand.drawn|cel animat\w*)\b/iu.test(positive)?'cel':null;
    const screen=['other','series','short','film','feature','animation'].includes(format);
    const explicitTask=/\b(?:deploy|export|package|publish|release|submit|port|debug|fix|troubleshoot|optimi[sz]e|test|compile)\b/iu;
    const subject=positive.split(/[.!?\n]/u)[0];
    const intent=explicitTask.test(subject)&&!/\b(?:make|create|design|prototype|build)\b/iu.test(subject)?
      null:pair&&outputs.includes('book')?'adaptation':
      (pair?outputs[0]:format)==='animation'&&/\b(?:two|2) (?:animated |anime |cartoon |drawn )?(?:characters|actors|performers)\b/iu.test(positive)?'duet':
      pair&&outputs[0]!=='film'&&pictureKinds.includes(outputs[0])?projectTypes[outputs[0]]??'board':
      pair?'adaptation':['interactive','adaptation','ad','trailer','book','stopmotion'].includes(format)?projectTypes[format]:
      genre??(screen?animated:null)??projectTypes[format]??(/^\s*(?:a |an |my )?(?:story|tale|novel)\b/iu.test(positive)?'fiction':null);
    const ranked=formats!==brief?pitchSuggestion(formats,media,null):inferred;
    const editing=shotIntent(formats);
    const preferred=(!pair&&['cut','soundpost','grade'].includes(editing)?editing:intent)??ranked.key;
    const gameTeam=play.some(([,key])=>key===preferred)||['quest','systems','design'].includes(preferred);
    const key=format==='film'&&gameTeam?'board':preferred;
    const chosen=key&&key!==inferred.key?pitchSuggestion(brief,media,key):inferred;
    const primary=chosen.jobs.length?chosen:inferred;
    const work=workflows.get(primary.key);
    if(!work||!primary.jobs.length)return null;
    const linked=primary.key!==ranked.key?[ranked.key]:[];
    // A trailer can be a second deliverable. Keep both editing the teaser and
    // planning its campaign available after the explicitly requested teams.
    const promotion=outputs.includes('trailer')?['trailer','campaign']:[];
    const extras=[...new Set([...linked,...ranked.requested,...promotion])].filter(key=>key!==primary.key&&
      workflows.has(key)&&!primary.omitted.includes(key)).slice(0,3);
    const tool=destinations(media,false).find(v=>v.path===work.tool);
    const [open,path]=editing===primary.key&&['grade','soundpost','cut'].includes(editing)?
      ['Open Content Studio','content']:Object.hasOwn(starts,primary.key)?starts[primary.key]:
      tool?['Open '+tool.name,tool.path]:['Open workspace','workspace'];
    const level=levels.has(primary.key);
    const stage=path==='film-stage'||(!level&&(format==='film'||(screen&&['board','cel','animate','miniature','realism','draw'].includes(primary.key))||primary.key==='campaign'));
    return {
      key:primary.key,title:work.title,lead:findSpecialist(primary.lead).name,
      members:primary.jobs.map(([id,job])=>({name:findSpecialist(id).name,job})),extras,
      check:level?path:work.test,open,path:level?'levels?idea=1':path==='film-stage'||['cel','duet'].includes(primary.key)?path+'?idea=1':path,
      level,stage,
      keepTeam:primary===inferred,excerpt:brief.length>briefLimit
    };
  }catch(error){
    if(error instanceof StudioError)return null;
    throw error;
  }
}

export function crewPreview(brief,media,base,e){
  const crew=openingCrew(brief,media);
  if(!crew)return '';
  const link=key=>base+'/workspace?idea=1'+(crew.excerpt||crew.keepTeam&&key===crew.key?'':'&amp;job='+encodeURIComponent(key));
  return `<section class="idea-starting" data-idea-team aria-label="Local crew suggestion">
    <div>
      <small>Suggested first step · Local</small>
      <h2>${e(crew.title)}</h2>
      <p>${e(crew.check)}</p>
      <details>
        <summary>${e(crew.lead)} and ${crew.members.length} ${crew.members.length===1?'specialist':'specialists'}</summary>
        <ul>${crew.members.map(({name,job})=>`<li><strong>${e(name)}</strong> ${e(job)}</li>`).join('')}</ul>
      </details>
    </div>
    <div class="idea-first-actions">
      <a class="action" data-idea-crew href="${link(crew.key)}">${crew.excerpt?'Choose a pitch excerpt':'Review this crew'} →</a>
      <a data-idea-editor href="${base}/${e(crew.path)}">${e(crew.open)}</a>
      ${crew.stage&&crew.path!=='film-stage?idea=1'?`<a data-idea-stage href="${base}/film-stage?idea=1">Block a scene in 3D</a>`:''}
      <a data-idea-lineup href="${base}/workspace/lineups?idea=1">Plan the full team</a>
      <small>${crew.excerpt?'Select what to share first.':'Nothing has been sent.'}</small>
    </div>
    ${crew.extras.length&&!crew.excerpt?`<nav aria-label="Other crews"><span>Also in your pitch</span>
      ${crew.extras.map(key=>`<a href="${link(key)}">${e(workflows.get(key).title)}</a>`).join('')}</nav>`:''}
  </section>`;
}
