import { engineReference, specialistTeams, studioLeadership } from './specialist-roster.mjs';
import {styleTeams,requestedStyles} from './workspace/style-teams.mjs';
import {genreTeams,requestedGenres} from './workspace/genre-teams.mjs';
import { normalized } from './crew-search.mjs';
import {identifySpecialists} from './crew-matches.mjs';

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
  ...Object.fromEntries(genreTeams.map(({role,terms})=>[role,terms])),
  ...Object.fromEntries(styleTeams.map(({role,terms})=>[role,terms])),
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
  'animator':['animation','animations','animators'],
  'rigging-specialist':['rigging'],
  'icon-artist':['icon','icons','transparent png','transparent pngs','transparent icons','png icons'],
  'texture-and-materials-artist':['textures','poly haven','polyhaven'],
  'sound-effects-designer':['sound effects','sfx','earshot','sound design','audio effects'],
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
  'production-designer':['production design','visual development','visdev','set design','design language','world design bible'],
  'character-designer':['character design','turnaround','model sheet','expression sheet','character silhouette','character turnaround'],
  'environment-artist':['environment art','environment design','set dressing','modular set','background art','location artist'],
  'prop-artist':['prop design','prop modeling','prop modelling','prop artist','hero prop','handheld object','interactive prop'],
  'look-development-artist':['look development','lookdev artist','material study','shader test','surface response','lighting comparison'],
  'inbetween-artist':['inbetweening','in between drawings','in between animation','inbetweens','tween artist','spacing chart','animation breakdowns','inbetweener','in between artist'],
  'animation-cleanup-artist':['cleanup animation','animation cleanup','clean up animation','animation clean up','clean up artist','cleanup artist','clean line pass','line cleanup','line boil'],
  'ink-and-paint-artist':['ink and paint','ink paint','cel painting','cel painter','digital ink','paint bucket','fill gaps','line coloring','ink & paint artist'],
  'background-painter':['background painting','painted backgrounds','background artist','background art','painted backdrop','background paint','matte painting','multiplane backgrounds'],
  '2d-effects-animator':['drawn effects','2d fx','2d effects','fx animator','hand drawn fx','hand drawn effects','cel effects','animated smoke','effects animation'],
  'animation-checker':['animation check','animation checking','animation checker','animation qa','exposure sheet check','check the exposures','check drawings','check animation','animation retakes','retake notes'],
  'animation-supervisor':['animation supervision','animation lead','lead animator','supervising animator','director of animation','animation director','supervise animation'],
  'movement-director':['movement direction','movement director','physical acting','body language','body acting','movement coach','physical performance','movement choreography'],
  'motion-capture-specialist':['motion capture','mocap','motion capture artist','performance capture','body tracking','retargeting','capture cleanup','motion retargeting','motion-capture'],
  'facial-animator':['facial acting','facial animation','facial animator','face animation','animate faces','eye darts','gaze shift','brow acting','facial performance'],
  'gameplay-animator':['gameplay animation','gameplay animator','locomotion blending','animation state machine','animation cancel','animation blending','motion matching','gameplay transitions','root motion'],
  'creature-animator':['creature animation','creature animator','quadruped animation','quadruped gait','animal locomotion','creature locomotion','creature movement','animate monsters'],
  'supervising-sound-editor':['sound supervision','supervising sound','sound spotting','post sound','sound post','sound editorial','sound post production'],
  'dialogue-editor':['dialogue editing','dialogue edit','dialog editor','dialogue cleanup','dialog cleanup','production dialogue','room tone','speech cleanup'],
  'adr-supervisor':['adr','additional dialogue recording','automated dialogue replacement','dialogue replacement','line pickup','dialogue pickups','re-recording dialogue'],
  'foley-artist':['foley','foley performance','footstep recording','prop sounds','footsteps and cloth','cloth rustle','performed effects'],
  'spatial-audio-designer':['spatial audio','3d audio','positional audio','positional sound','binaural audio','sound occlusion','audio attenuation','distance falloff'],
  'animation-layout-artist':['anime layout','animation layout','layout artist','background layout','multiplane'],
  'character-modeler':['character modeling','character modelling','character sculpt','facial topology','character mesh'],
  'cel-animator':['cel animation','2d animation','hand drawn animation','inbetweens','traditional animation'],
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

export const briefTerms={phrases,leadIds:[...leaders],councilIds:councils.map(c=>c.id)};

export function matchBrief(brief) {
  const response=identifySpecialists(brief,briefTerms);
  response.matches=requestedStyles(brief,requestedGenres(brief,response.matches));
  return response;
}
