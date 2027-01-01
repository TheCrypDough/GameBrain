import {styleCues} from './style-teams.mjs';
import {genres} from './genre-teams.mjs';
import {shotIntent,formatHints,positivePitch} from './screen.mjs';
import {formats,pictureKinds,separatePieces,suggestOutputs} from '../production/plan.mjs';

// These are editable work orders. The selected format never changes the
// project, chooses a provider or authorizes publication.
const opening='spark @audience-researcher';
const film='board camera take sound cut';
const close='proof deliver launch';
const game='design input layout @gameplay-systems-engineer teach';
const first='@production-coordinator';
export const lineups={
  game:        `${opening} ${game} @playability-specialist deliver launch`,
  mmo:         `${opening} design lore world @gameplay-systems-engineer online @world-streaming-engineer ongoing @performance-qa-specialist deliver launch`,
  ar:          `${opening} design spatial input @accessibility-qa-specialist deliver launch`,
  vr:          `${opening} spatial simulation sound input @playability-specialist deliver launch`,
  film:        `${opening} @screenwriter wardrobe ${film} ${close}`,
  series:      `${opening} lore @storyline-specialist @narrative-continuity-specialist ${film} ${close}`,
  interactive: `${opening} narrative board play input sound cut @playability-specialist ${close}`,
  ad:          `@audience-researcher campaign board take sound cut ${close}`,
  trailer:     `@audience-researcher campaign @asset-rights-specialist score cut trailer ${close}`,
  short:       `${opening} ${film} ${close}`,
  book:        `${opening} lore @character-development-specialist fiction @continuity-editor @prose-writer @publishing-coordinator launch`,
  other:       `${opening} ${first} @overall-design-specialist @independent-evidence-reviewer launch`,
  animation:   `${opening} direction wardrobe board draw cel sound cut ${close}`,
  stopmotion:  `${opening} direction board model miniature camera @animator @lighting-artist sound cut ${close}`,
  feature:     `${opening} direction wardrobe board model creature camera animate staging coverage dubbing sound cut ${close}`,
  filmgame:    `${opening} lore narrative design board @gameplay-designer input layout staging takeover payoff @gameplay-systems-engineer sound cut @playability-specialist ${close}`,
  adaptation:  `${opening} lore fiction adaptation narrative board play @narrative-continuity-specialist @playability-specialist launch`,
  custom:      ''
};
export const labels={...formats,filmgame:'Film & game',adaptation:'Book, film & game',custom:'Choose every step'};
export const stepLimit=32;

export function startingFormat(brief,fallback){
  const words=formatHints(positivePitch(brief));
  const kinds=suggestOutputs(words,'content').map(row=>row.kind);
  if(!separatePieces(brief)&&kinds.some(k=>pictureKinds.includes(k))&&kinds.some(k=>['game','mmo','ar','vr'].includes(k))){
    return kinds.includes('book')?'adaptation':'filmgame';
  }
  const first=kinds[0];
  if(['other','film','short'].includes(first)){
    if(/\b(?:3d (?:animat\w*|anime|cartoon\w*)|animated feature|feature animation)\b/iu.test(words))return 'feature';
    if(/\b(?:anime|cartoon|2d animat\w*|hand.drawn|cel animat\w*)\b/iu.test(words))return 'animation';
  }
  if(first==='other'&&/\b(?:stealth|life sim\w*|run and gun|action combat|voxel game|infiltration|role.playing)\b/iu.test(words))return 'game';
  return first&&first!=='other'?first:fallback;
}

const cues=[
  ...genres.map(([pattern,row])=>[pattern,row.key]),
  ...styleCues.map(([pattern,row])=>[pattern,row.key]),
  [/\b(?:project look|palette team|make a look|visual treatment|look development)\b/iu,'lookdev'],
  [/\b(?:animation clean ?up|cel clean ?up|clean ?up (?:animation|drawings)|inbetween(?:s|ing)?|ink and paint|hand drawn effects|2d effects|animation check(?:er|ing)?|animation retake\w*)\b/iu,'finishcel'],
  [/\b(?:camera key(?:frame)?s?|key (?:a |the )?camera|camera team|lens and focus|truck and dolly|dolly and focus)\b/iu,'framecamera'],
  [/\b(?:multi ?plane(?: camera)?|parallax (?:shot|camera|layers)|background painting|painted background|background painter|layered shot)\b/iu,'multiplane'],
  [/\b(?:(?:cartoon|anime|drawn|animated|2d) (?:pair|partners|exchange|duet|handoff)|(?:two|2) (?:animated|cartoon|anime|drawn) (?:actors|characters|performers)|(?:two|2) (?:actors|characters|performers) in (?:a |an )?(?:cartoon|anime|hand drawn|2d animation))\b/iu,'draw duet'],
  [/\b(?:anime|cartoon|2d animat\w*|hand.drawn|cel animation)\b/iu,'draw cel'],
  [/\b(?:hyper.?real\w*|photoreal\w*|live action)\b/iu,'realism portrait'],
  [/\b(?:futuris\w*|sci.fi|art direction)\b/iu,'direction grade'],
  [/\b(?:blender|3d animat\w*)\b/iu,'model camera'],
  [/\b(?:cities|city|street view|google earth)\b/iu,'city'],
  [/\b(?:weather|water|foliage|terrain)\b/iu,'world'],
  [/\b(?:location scout(?:ing)?|scout a location|outdoor (?:performance|scene)|film (?:actors|on location))\b/iu,'scouting'],
  [/\b(?:flyover|drone shot|film a landscape|aerial reveal|landscape camera)\b/iu,'flyover'],
  [/\b(?:3d landscape|coastal terrain|stormy shore|moving forest|shape a landscape)\b/iu,'habitat'],
  [/\bvoxel\w*\b/iu,'voxel'],
  [/\b(?:npc behavio[u]?r|companion|playable npc|npc visit|keep a promise)\b/iu,'companion'],
  [/\b(?:npc|npcs)\b/iu,'characters'],
  [/\b(?:crafting|recipe\w*|material economy|progression)\b/iu,'systems'],
  [/\b(?:fps|first.person shooter|shooter)\b/iu,'shooter combat'],
  [/\b(?:playable (?:cartoon|anime|drawing|sprite)|(?:player|animated) sprites?|(?:cartoon|anime|2d) platformer)\b/iu,'sprites scroll'],
  [/\b(?:side.?scroller|platformer)\b/iu,'scroll'],
  [/\b(?:life sim\w*|simulated lives)\b/iu,'life'],
  [/\b(?:quest conversation|npc repl(?:y|ies)|npc reactions?|quest dialogue|direct a reply|keeper replies|quest giver)\b/iu,'npcreply'],
  [/\b(?:rpg|role.playing|mmorpg)\b/iu,'quest'],
  [/\b(?:stealth|infiltration)\b/iu,'stealth'],
  [/\b(?:online|multiplayer|mmorpg|mmo)\b/iu,'online'],
  [/\b(?:branching film|earlier (?:decision|choice)|paths? rejoin|story payoff)\b/iu,'payoff'],
  [/\b(?:playable scene|step into the film|control the actor)\b/iu,'takeover'],
  [/\b(?:cut\s?scenes?|when to cut|game to film)\b/iu,'intercut'],
  [/\b(?:lip.?sync|dub\w*)\b/iu,'sync dubbing'],
  [/\b(?:dialogue|dialog|talking|branching lines)\b/iu,'characters'],
  [/\b(?:vfx|particle\w*|visual effects)\b/iu,'@vfx-artist'],
  [/\b(?:lighting|light rig)\b/iu,'@lighting-artist'],
  [/\b(?:draping|drape|mantle|cape|crosswind|scarves|scarf|cloth physics|moving fabric)\b/iu,'drape'],
  [/\b(?:cloth|clothing|costume\w*|makeup|fashion)\b/iu,'wardrobe'],
  [/\b(?:rigging|mocap|motion capture)\b/iu,'@rigging-specialist animate'],
  [/\b(?:narrat\w*|voice[- ]?(?:acting|over)|casting)\b/iu,'@casting-director @voice-specialist'],
  [/\b(?:creature (?:animation|motion|locomotion|performance|gait|animator)|quadruped|animal locomotion|monster movement)\b/iu,'creaturemotion'],
  [/\b(?:change of expression|facial expressions?|face keys?|direct a reaction|brow angle|mouth corners)\b/iu,'facekey'],
  [/\b(?:pose keys?|key a pose|3d pose|pose (?:crew|team|editor|keyframes?)|key pose)\b/iu,'posecrew'],
  [/\b(?:physical acting|body language|character acting|facial act\w*|facial animation|movement director|animation supervision|motion capture|mocap|gameplay animation)\b/iu,'acting'],
  [/\b(?:sound post|sound editorial|room tone|dialogue (?:cleanup|edit\w*)|adr|foley artist|spatial audio|positional audio)\b/iu,'soundpost'],
  [/\b(?:soundscape|foley|footsteps?|place a sound|sound cues?|sound effects?)\b/iu,'soundscape'],
  [/\b(?:soundtrack|score composer|music\w*)\b/iu,'score'],
  [/\b(?:locali[sz]\w*|translation\w*|subtitles?)\b/iu,'languages'],
  [/\b(?:hud|menu\w*|ui|user interface)\b/iu,'interface'],
  [/\b(?:gdd|game design document)\b/iu,'design'],
  [/\b(?:playtest|testers?|testing|qa)\b/iu,'proof'],
  [/\b(?:trailers?|teasers?|title cards?)\b/iu,'trailer'],
  [/\b(?:marketing campaign|social campaign)\b/iu,'campaign']
];

export function startingSteps(kind,brief,recommended=[]){
  const list=lineups[kind].split(' ').filter(Boolean);
  if(!list.length)return [];
  function insert(key,anchors){
    if(list.includes(key)||list.length>=stepLimit)return;
    const i=list.findIndex(k=>anchors.includes(k));
    list.splice(i<0?list.length:i,0,key);
  }
  const finish=['proof','deliver','launch'];
  const build=['camera','take','cel','animate','play','systems','@gameplay-systems-engineer','teach','cut',...finish];
  // Reserve space for requested tools and launch platforms first.
  for(const key of recommended)insert(key,key.endsWith('-release-specialist')?['deliver','launch']:build);
  const words=formatHints(positivePitch(brief));
  const shot=shotIntent(words);
  if(shot)insert(shot,['cut',...finish]);
  for(const [match,steps] of cues)if(match.test(words))for(const key of steps.split(' ')){
    const art=['direction','grade','wardrobe','@casting-director','@rigging-specialist'];
    const late=['languages','campaign','trailer','proof'];
    const anchors=late.includes(key)?finish:art.includes(key)?['wardrobe','board','draw','model',...build]:build;
    insert(key,anchors);
  }
  return list;
}

// A rehearsal ends with an observable check. It is an editable suggestion,
// never an alternative way to dispatch agents or replace a project plan.
const take=(title,keys,check)=>({title,steps:keys.split(' '),check});
const focus={
  game:take('Try one game loop','@main-studio-agent design @playability-specialist','Can a new player see what to try, notice the result and choose a different action on the next attempt?'),
  mmo:take('Meet in one shared space','@multiplayer-engineer online @test-engineer','Have two players reach for the same item. After one reconnects, do both see the same owner?'),
  ar:take('Place one object','@xr-interaction-designer spatial @accessibility-qa-specialist','Place an object, look away and return. Can a seated player still find and move it?'),
  vr:take('Reach one destination','@xr-interaction-designer input @playability-specialist','Can a seated player turn, reach the goal and reset without leaning through a wall?'),
  film:take('Stage a reveal','@screenwriter board @cinematographer','Watch the sequence muted. Can you tell exactly when the character notices the change?'),
  short:take('Make one cut count','@film-director board @editor','Remove the middle shot. Does the last image still change the meaning of the first?'),
  series:take('Carry a detail between episodes','@storyline-specialist lore @narrative-continuity-specialist','Can you trace who learned the secret and when they first acted on it?'),
  interactive:take('Hand control to the player','@narrative-systems-designer play @playability-specialist','Watch, skip and retry. Can the player make the same choice without losing a clue?'),
  ad:take('Show the promise','@audience-researcher board @store-copywriter','Pause before the last frame. Can someone explain the benefit without reading the headline?'),
  trailer:take('Earn the final image','@editor campaign @asset-rights-specialist','Can you match every promise to a cleared shot that the audience can actually see in the work?'),
  book:take('Change a character’s mind','@character-development-specialist fiction @continuity-editor','Point to the sentence that changes the decision. Does the character know enough at that moment?'),
  animation:take('Animate one gesture','@animation-layout-artist cel @editor','Play the poses at speed. Can you read the intention before the movement starts?'),
  stopmotion:take('Animate one small movement','@styling-specialist miniature @continuity-editor','Does the set stay still as the character changes pose?'),
  feature:take('Stage a 3D performance','@rigging-specialist animate @cinematographer','Check the silhouette from the final camera. Do planted feet stay still as the weight shifts?'),
  filmgame:take('Show and play the same choice','@narrative-systems-designer board @gameplay-designer','Can a player discover the consequence of a choice on their own, even without seeing the film?'),
  adaptation:take('Follow one beat across formats','@prose-writer board play','Can a reader, a viewer and a player each discover the same clue, even if the film is skipped?'),
  other:take('Explore one idea','@dreamer spark @independent-evidence-reviewer','Which assumption could change your mind? Make the smallest thing that would settle it.')
};
const topics=[
  ...genres.map(([pattern,row])=>[pattern,take(row.title,row.order,row.check)]),
  [/\b(?:playable (?:cartoon|anime|drawing|sprite)|(?:player|animated) sprites?|(?:cartoon|anime) platformer|run cycle)\b/iu,take('Play the drawings','@character-development-specialist sprites @playability-specialist','Can you tell the rise from the fall before touching the ground?')],
  [/\b(?:platformers?|side[- ]?scrollers?)\b/iu,take('Land a jump','@animator scroll @playability-specialist','Try the first gap on a keyboard and a touchscreen. Is the landing visible before the jump?')],
  [/\b(?:life sim\w*|household sim\w*|simulated lives)\b/iu,take('Test a shared routine','@character-development-specialist life @database-engineer','Can both characters recover from a missed appointment without losing their other goals?')],
  [/\b(?:rpg|role[- ]?playing|branching quest)\b/iu,take('Return after a decision','@game-writer quest @playability-specialist','Can the player refuse the offer, take either route and come back without getting paid twice?')],
  [/\b(?:npcs?|dialogue)\b/iu,take('Try a second conversation','@npc-writer characters @test-engineer','Choose a reply and come back. Does the character remember only what they heard?')],
  [/\b(?:craft\w*|recipes?|economy|progression)\b/iu,take('Play a recipe','@crafting-designer systems @game-economy-designer','Can you craft the item and still finish? Repeat the trade to check for free rewards.')],
  [/\b(?:stealth|infiltration)\b/iu,take('Cross one sightline','@level-designer stealth @playability-specialist','Can you predict when the guard will spot you and recover after a mistake?')],
  [/\b(?:combat|shooter|enemies|boss)\b/iu,take('Read an attack','@encounter-designer combat @playability-specialist','Mute the sound. Can a new player see the warning, respond in time and try again?')],
  [/\b(?:project look|palette team|make a look|visual treatment|look development)\b/iu,take('Build a project look','@concept-artist lookdev @cinematographer','Does the same figure read on both a large and a small screen?')],
  [/\b(?:location scout(?:ing)?|scout a location|outdoor (?:performance|scene)|film (?:actors|on location))\b/iu,take('Film on location','@film-director scouting @continuity-editor','Can you still read the actor against the sky after the cut?')],
  [/\b(?:flyover|drone shot|film a landscape|aerial reveal|landscape camera)\b/iu,take('Film a landscape','@concept-artist flyover @continuity-editor','Does the camera keep the route legible through the cut?')],
  [/\b(?:3d landscape|coastal terrain|stormy shore|moving forest|shape a landscape)\b/iu,take('Test a landscape','@concept-artist habitat @cinematographer','Which low viewpoint keeps the subject clear through the weather change?')],
  [/\b(?:voxel|voxels)\b/iu,take('Change one block','@level-designer voxel @test-engineer','Remove a block at a chunk boundary. Does the path stay open after a reload?')]
];
export function firstPass(kind,brief){
  const shot=shotIntent(positivePitch(brief));
  if(shot==='printmark')return take('Play the print','@fashion-and-costume-designer printmark @playability-specialist','Check the moving print, touch the design and let the same shot pass.');
  if(shot==='capturemove')return take('Capture a performance','@movement-director capturemove @gameplay-animator','Compare the signal in the recording, on the film actor and above the waist after the player moves.');
  if(shot==='clue')return take('Play a filmed clue','@gameplay-designer clue @playability-specialist','Tap the clue and let it pass. Can you tell why the two outcomes differ?');
  if(shot==='cut')return take('Try another order','@film-director cut @continuity-editor','Keep the same trims. Lead with a different shot and check whether the audience still understands the last action.');
  if(shot==='grade')return take('Compare the light','@cinematographer grade @colorist','Match one area in both pictures, then replay the cut at phone size. Can you follow the same detail?');
  if(shot==='soundpost')return take('Hear the change','@supervising-sound-editor soundpost @audio-mixer','Compare the same phrase in two mixes. Can you hear the first word and the cue for the next action?');
  if(shot==='reframe')return take('Frame the reveal','@film-director reframe @continuity-editor','Check the tightest edge at phone size. Does the subject stay clear through the turn?');
  if(kind==='game'){
    const words=formatHints(positivePitch(brief));
    for(const [pattern,pass] of topics)if(pattern.test(words))return pass;
  }
  const subject=formatHints(positivePitch(brief)).replace(/\banime layout\b/giu,'');
  const style=styleCues.find(([pattern])=>pattern.test(subject))?.[1];
  if(style&&[style.kind,'film','short','animation','feature','interactive','stopmotion'].includes(kind))
    return take(style.title,style.order,style.check);
  return focus[kind];
}
