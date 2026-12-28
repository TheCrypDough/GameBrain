import { engineReference, specialistTeams, studioLeadership } from './specialist-roster.mjs';
import { normalized } from './crew-search.mjs';

const roster = specialistTeams.flatMap(team => team.specialists);
const leads = [...studioLeadership, ...specialistTeams.map(team => team.lead)];
const leaders = new Set(leads.map(lead => lead.id));
const councils = [
  { id:'judges', name:'Council of Judges' },
  { id:'improvement', name:'Improvement Council' }
];

// Keep recognizable requests in the brief, even with a small local model.
// Match a whole phrase so "unrealistic" and "community" aren't engine names.
const aliases = {
  'three-js-specialist':['threejs','3js','3.js'],
  'unreal-specialist':['UE5','UE4','ue 5'],
  'godot-specialist':['godot4','godot3'],
  'babylon-js-specialist':['babylonjs'],
  'roblox-studio-specialist':['roblox'],
  'ren-py-specialist':['renpy'],
  'documentation-researcher':['docs','documentation','manuals','manual','reference docs'],
  'reddit-researcher':['reddit','subreddit','subreddits'],
  'forum-researcher':['forum','forums','discourse','issue tracker','discussion boards','forum posts'],
  'workarounds-and-fixes-specialist':['workaround','workarounds','fixes','cheat sheet','cheats','cheats fixes','bug fixes'],
  'open-source-scout':['open source','oss','opensource','open source projects','opensource projects'],
  'fashion-and-costume-designer':['costume','costumes','fashion','wardrobe','raincoat','hood','outfit'],
  'cloth-and-deformation-specialist':['cloth','fabric simulation','nedo','clothes physics'],
  'makeup-designer':['makeup','make up artist','make up and fashion'],
  'animator':['animation','animations'],
  'rigging-specialist':['rigging'],
  'icon-artist':['icon','icons','transparent png','transparent pngs','transparent icons','png icons'],
  'texture-and-materials-artist':['textures','poly haven','polyhaven'],
  'sound-effects-designer':['sound effects','sfx','earshot','foley','sound design','audio effects'],
  'score-composer':['compose a score','film score','soundtrack','score','musical score','original score','orchestral score'],
  'music-specialist':['music'],
  'voice-specialist':['voice','voices','voiceover','voice skill','eleven labs','elevenlabs'],
  'casting-director':['cast','casting'],
  'dialogue-specialist':['dialogue','dialog','dialogue writing'],
  'editor-automation-specialist':['editor manipulation','editor automation','editor script','editor macro'],
  'gameplay-systems-engineer':['gameplay systems','gameplay programming'],
  'debugging-specialist':['debugging','debugger','reproduce a bug'],
  'test-engineer':['testing','test suite','automated tests'],
  'playability-specialist':['playability','playtesting'],
  'ui-ux-designer':['ui ux','user interface','ui design','ux design'],
  'menu-and-hud-specialist':['menu','menus','hud'],
  'gameplay-designer':['gameplay','player loop','game loop','gameplay design'],
  'controls-designer':['controls','button','joystick','key bindings','aim assist','gamepad'],
  'live-ai-character-engineer':['live ai characters','live ai character','live ai npc'],
  'npc-behavior-engineer':['npc','npcs'],
  'database-engineer':['database','databases','sqlite'],
  'multiplayer-engineer':['multiplayer','co op'],
  'online-services-engineer':['online services','matchmaking','online'],
  'steam-release-specialist':['steamworks','for steam','steam page','on Steam','steam release','steam launch','steam deck','steam store','to Steam','steamworks sdk'],
  'ios-release-specialist':['ios','iphone','ipad'],
  'android-release-specialist':['android'],
  'linux-release-specialist':['linux','omarchy'],
  'windows-release-specialist':['windows pc','on windows','for windows','windows release'],
  'macos-release-specialist':['macos','mac os'],
  'xbox-release-specialist':['xbox'],
  'playstation-release-specialist':['playstation','ps5'],
  'nintendo-switch-release-specialist':['nintendo switch','switch 2'],
  'launch-producer':['launch plan','launch my','game launch'],
  'store-copywriter':['store copy','store description','store listing','store page copy'],
  'audience-researcher':['reach players','target audience','find an audience','reach viewers','first audience'],
  'trailer-and-shorts-producer':['trailer','trailers'],
  'free-asset-scout':['free assets','free models','free textures'],
  'blender-build-specialist':['blender builds','blender build','model in blender','build in blender'],
  'blender-camera-and-shots-specialist':['blender camera','blender shots','blender shot','blender shots camera'],
  'worldbuilding-specialist':['worldbuilding','world building'],
  'lip-sync-timing-specialist':['lip sync','lipsync'],
  'concept-artist':['concept art'],
  'world-model-and-backdrop-specialist':['world model','backdrop','worldmodel','worldmodel backdrop'],
  'lighting-artist':['lighting'],
  'vfx-artist':['vfx','visual effects'],
  'color-gradients-specialist':['gradient','gradients'],
  'color-direction-specialist':['color palette','color grade','colour palette'],
  'voxel-specialist':['voxel','voxels'],
  'storyboard-artist':['storyboard','storyboards','storyboarding'],
  'water-simulation-specialist':['water physics','water simulation'],
  'geospatial-mapping-specialist':['google earth','geospatial','terrain mapping'],
  'city-generation-specialist':['generate a city','city generation'],
  'terrain-generation-specialist':['terrain generation','terrain generator','generate terrain'],
  'wind-systems-specialist':['wind physics','wind simulation'],
  'weather-systems-specialist':['weather physics','weather system'],
  'foliage-physics-specialist':['foliage physics','foliage simulation'],
  'gdd-specialist':['gdd','game design document','bmad','gdd bmad'],
  'first-person-shooter-specialist':['first person shooter','fps game','fp shooter','fps shooter'],
  'mmorpg-specialist':['mmorpg'],
  'sidescroller-specialist':['side scroller','sidescroller'],
  'stealth-action-specialist':['stealth action','stealth game','stealth','metal gear solid type','metal gear solid style'],
  'action-combat-designer':['action combat'],
  'mechanics-designer':['mechanics'],
  'physics-engineer':['physics engine','rigid bodies','game physics','physics'],
  'narrator':['narration'],
  'cutaway-and-sequence-planner':['cutaways','cutaway'],
  'storyline-specialist':['storyline','storyline planning'],
  'character-development-specialist':['character development','character arc'],
  'monsters-and-enemies-designer':['monsters','enemies'],
  'encounter-designer':['enemy encounters'],
  'fictional-attacks-and-weaponry-designer':['attacks','weaponry'],
  'crafting-designer':['crafting'],
  'progression-designer':['progression'],
  '3d-life-simulation-specialist':['3d sims style','3d life sim','3d life simulation','sims style','life sim','life simulation','life simulator'],
  'rpg-specialist':['rpg','role playing game','roleplaying game'],
  '3d-modeler':['3d','3d modeling','3d modelling'],
  '2d-artist':['2d','2d art'],
  'level-designer':['levels','level design','level layout','design a level'],
  'map-designer':['maps','map design','world map'],
  'screenwriter':['screenwriting','screenplay','film writing','movie writing','write a screenplay','write a script'],
  'game-writer':['writing','game writing','write a game','game script'],
  'npc-writer':['npc writing','npc backstory'],
  'platform-integration-specialist':['platforms','platform integration','cross platform'],
  'rendering-and-shader-specialist':['rendering','shaders','shader'],
  'editor':['editing','video editing','film editing','film editor','video editor'],
  'inspiration-researcher':['inspiration','inspiration research'],
  'immersiveness-specialist':['immersiveness','immersion'],
  'styling-specialist':['styling','visual style'],
  'overall-design-specialist':['overall design','design direction'],
  'production-coordinator':['coordinator','production coordination','call sheet','crew scheduling','dependency tracking'],
  'prose-writer':['prose','novel','novelist','book writer','chapter writing','manuscript'],
  'narrative-systems-designer':['narrative systems','branching logic','narrative physics','story flags','consequence tracking'],
  'game-economy-designer':['economy','game economy','resource balance','loot balance','currencies','sources and sinks'],
  'animation-layout-artist':['anime','anime layout','animation layout','layout artist','background layout','multiplane'],
  'character-modeler':['character modeling','character modelling','character sculpt','facial topology','character mesh'],
  'cel-animator':['cel animation','2d animation','hand drawn animation','cartoon animation','inbetweens','traditional animation','anime animation'],
  'cinematographer':['cinematography','director of photography','lensing','camera department'],
  'compositor':['compositing','green screen','roto','rotoscoping','matte edge','keying','alpha compositing'],
  'colorist':['color grading','colour grading','shot matching','di colorist','creative lut','grade footage'],
  'xr-interaction-designer':['ar','vr','xr','augmented reality','virtual reality','mixed reality','spatial computing','hand tracking'],
  'world-streaming-engineer':['world streaming','open world streaming','level streaming','world partition','lod','level of detail','streaming cells'],
  'live-operations-engineer':['liveops','live ops','live operations','server events','seasonal events','live service'],
  'localization-specialist':['localization','localisation','translation','subtitles','language support','internationalization','i18n'],
  'creative-director':['director'],
  'art-assets-lead':['art','art lead'],
  'marketing-audience-lead':['marketing','marketing team','marketing lead'],
  'qa-playtest-lead':['qa','quality assurance','qa lead'],
  'asset-librarian':['assets','asset library','manage assets'],
  'technical-art-lead':['technical art'],
  'narrative-worlds-lead':['narrative lead'],
  'film-director':['movie director'],
  'video-prompt-specialist':['higgsfield','video prompts','seedance'],
  'audio-mixer':['audio mixing','audio mix'],
  'film-delivery-specialist':['film delivery'],
  'browser-release-specialist':['web release']
};

function titles(role) {
  const terms = [role.name,...(aliases[role.id] ?? [])];
  if (engineReference(role) && role.team==='Engineering') {
    if (role.id==='brutal-specialist') terms.push('brutal engine','in brutal','using brutal','use brutal');
    else if (role.id==='construct-specialist') terms.push('construct 3','construct 2','construct engine','in construct','using construct','use construct');
    else terms.push(role.name.replace(/ Specialist$/u,''));
  }
  return terms;
}

// Related tasks may need two specialists in a search, while a proposal
// assigns only the craft named at that point in the brief.
const related = {
  'npc-writer': 'npcs',
  'live-ai-character-engineer': 'npcs',
  'music-specialist': 'music sfx',
  'sound-effects-designer': 'music sfx earshot skill for sound',
  'asset-librarian': 'assets and free assets',
  'free-asset-scout': 'assets and free assets',
  'cutaway-and-sequence-planner': 'cutaways storyline planning',
  'storyline-specialist': 'cutaways storyline planning',
  'ui-ux-designer': 'ui ux menus',
  'menu-and-hud-specialist': 'ui ux menus',
  'texture-and-materials-artist': 'polyhaven textures',
  'icon-artist': 'transparent pngs for icons',
  'forum-researcher': 'forum fixes',
  'blender-build-specialist': 'blender model',
  'blender-camera-and-shots-specialist': 'blender shots camera'
};

export function roleTerms(role) {
  return [role.name, roleAliases(role)].join(' ').trim();
}

// The directory already carries the name in each role heading.
export function roleAliases(role) {
  return [...titles(role).slice(1), related[role.id] ?? '',engineReference(role) ? 'game engine' : ''].join(' ').trim();
}

const phrases = [...roster,...leads,...councils].map(role => [role.id,titles(role).map(normalized)]);

function applies(text, term, at) {
  const left = text.slice(0,at);
  const right = text.slice(at+term.length);
  switch (term.trim()) {
    case 'score': return !/\b(?:high|top|best|final|team|your|total|player|player s|my|low|points|current|save|keep|increase|display|show|track|double|update|the game|save the|track the|update the|increase the|show the|display the)\s*$/u.test(left)
      && !/^(?:a goal|\d+|points|goals|board|counter|display|hud|on the hud|to the hud|on the scoreboard|multiplier|screen|attack|bonus)\b/u.test(right);
    case 'levels': return !/\b(?:audio|volume|gain|sound|audible|music|noise|water|sea|blood|difficulty|energy|stress|brightness|contrast|exposure|health|light|skill)$/u.test(left);
    case 'maps': return !/\b(?:height|displacement|texture|normal|color|colour|roughness|shadow|uv|light|material|metallic|google)$/u.test(left);
    case 'platforms': return !/\b(?:floating|jumping|jump between|falling|moving|vanishing|jump on|wooden|sinking|rotating|swinging)$/u.test(left);
    case 'writing': return !/\b(?:file|reading and|database)$/u.test(left);
    default: return true;
  }
}

export function matchBrief(brief) {
  const text=normalized(brief);
  const contains=value=>text.includes(normalized(value));
  const hits = [];
  const omitted = new Set();
  // Prefer a specific title such as "Continuity Editor" over the shorter
  // "Editor" inside it. A separate request for both still selects both.
  const spans=[];
  for (const [id,terms] of phrases) {
    for(const term of terms) {
      for(let at=text.indexOf(term);at>=0;at=text.indexOf(term,at+term.length-1)) {
        if (!applies(text,term,at)) continue;
        const craft = term===' writing ' && ['film','movie','screenplay','screenwriting'].some(contains) &&
          !['playable','game','interactive'].some(contains) ? 'screenwriter' : id;
        spans.push({id:craft,at,end:at+term.length});
      }
    }
  }

  // A store called Steam is different from a steam effect. Likewise BRUTAL
  // may be an engine, while "a brutal level" is ordinary difficulty.
  for(const [name,id] of [['Steam','steam-release-specialist'],['BRUTAL','brutal-specialist'],['Construct','construct-specialist']]){
    const term=normalized(name);
    const at=text.indexOf(term);
    const product=name==='Steam' ? /\bSteam\b(?!\s+(?:effects?|cloud|rising|engine|from|rises|vents|pours|hiss))/u.test(brief)
      : name==='BRUTAL' && /\bBRUTAL\b/u.test(brief);
    if(at>=0 && (text===term || product)) spans.push({id,at,end:at+term.length});
  }
  if(contains('blender')){
    const camera=['camera','shot','shots','cinematography','lens'].some(contains);
    const at=text.indexOf(' blender ');
    spans.push({id:camera?'blender-camera-and-shots-specialist':'blender-build-specialist',at,end:at+' blender '.length,blender:true});
  }

  // Keep "no voice or lip sync" together, but stop at a new sentence.
  const boundaries = new Set();
  let offset=0;
  for(const part of brief.split(/[.!?。！？;\n]+/u)){
    const words = normalized(part).trim();
    if(!words) continue;
    offset += words.length + 1;
    boundaries.add(offset);
  }
  const ends=[...boundaries];
  const sentenceStart=at=>ends.findLast(end=>end<=at)??0;
  const skip=at=>/\b(?:no|without|avoid|skip|exclude|instead of|not|(?:don t|do not) (?:use|ask|include|invite))(?: (?:the|a|an|any|our))?$/u
    .test(text.slice(sentenceStart(at),at));
  spans.sort((a,b)=>a.at-b.at || b.end-a.end);
  let end=-1, excluded=false;
  for(const span of spans){
    if(span.end<=end) continue;
    const linked = span.at === end-1 || /^(?:or|and|nor)(?: (?:the|a|an|any|our))?$/u.test(text.slice(end,span.at));
    excluded = skip(span.at) || (excluded && linked && sentenceStart(span.at)<end-1);
    end=span.end;
    if(!excluded) hits.push(span.id);
    else if(span.blender) {
      omitted.add('blender-camera-and-shots-specialist');
      omitted.add('blender-build-specialist');
    } else omitted.add(span.id);
  }
  const requested=[...new Set(hits.filter(id=>!omitted.has(id)))];
  const split = ['playable movie','playable film','interactive film','interactive movie'].some(contains) ||
    (['film','movie','cutscene'].some(contains) && ['player','in play','when i play','player action','during gameplay'].some(contains));
  const namedLeads = requested.filter(id=>leaders.has(id));
  const reviews = requested.filter(id=>councils.some(c=>c.id===id));
  const matches = requested.filter(id=>!leaders.has(id) && !reviews.includes(id));
  return { matches,namedLeads,reviews,split,omitted:[...omitted] };
}
