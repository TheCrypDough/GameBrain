import {formats,suggestOutputs} from '../production/plan.mjs';

// These are editable work orders. The selected format never changes the
// project, chooses a provider or authorizes publication.
const opening='spark @audience-researcher';
const film='board camera take sound cut';
const close='proof deliver launch';
const game='design input layout systems teach';
const first='@production-coordinator';
export const lineups={
  game:        `${opening} ${game} @playability-specialist deliver launch`,
  mmo:         `${opening} design lore world systems online @world-streaming-engineer ongoing @performance-qa-specialist deliver launch`,
  ar:          `${opening} design spatial input @accessibility-qa-specialist deliver launch`,
  vr:          `${opening} spatial simulation sound input @playability-specialist deliver launch`,
  film:        `${opening} @screenwriter wardrobe ${film} ${close}`,
  series:      `${opening} lore @storyline-specialist @narrative-continuity-specialist ${film} ${close}`,
  interactive: `${opening} narrative board play input sound cut @playability-specialist ${close}`,
  ad:          `@audience-researcher campaign board take sound cut ${close}`,
  trailer:     `@audience-researcher campaign @asset-rights-specialist score cut ${close}`,
  short:       `${opening} ${film} ${close}`,
  book:        `${opening} lore @character-development-specialist fiction @continuity-editor @prose-writer @publishing-coordinator launch`,
  other:       `${opening} ${first} @overall-design-specialist @independent-evidence-reviewer launch`,
  animation:   `${opening} direction wardrobe board draw cel sound cut ${close}`,
  feature:     `${opening} direction wardrobe board model creature camera animate staging coverage sound cut ${close}`,
  adaptation:  `${opening} lore fiction adaptation narrative board play @narrative-continuity-specialist @playability-specialist launch`,
  custom:      ''
};
export const labels={...formats,animation:'Drawn animation',feature:'3D animation',adaptation:'Book, film & game',custom:'Choose every step'};
export const stepLimit=32;

export function startingFormat(brief,fallback){
  const kinds=suggestOutputs(brief,'content').map(row=>row.kind);
  if(kinds.includes('book')&&kinds.includes('film')&&kinds.includes('game'))return 'adaptation';
  const first=kinds[0];
  if(['other','film','short'].includes(first)){
    if(/\b(?:3d animat\w*|animated feature|feature animation)\b/iu.test(brief))return 'feature';
    if(/\b(?:anime|cartoon|2d animation|hand.drawn|cel animation)\b/iu.test(brief))return 'animation';
  }
  return first&&first!=='other'?first:fallback;
}

const cues=[
  [/\b(?:anime|cartoon|2d animation|hand.drawn|cel animation)\b/iu,'draw cel'],
  [/\b(?:hyper.?real\w*|photoreal\w*|live action)\b/iu,'realism portrait'],
  [/\b(?:futuris\w*|sci.fi|art direction)\b/iu,'direction grade'],
  [/\b(?:blender|3d animat\w*)\b/iu,'model camera'],
  [/\b(?:cities|city|street view|google earth)\b/iu,'city'],
  [/\b(?:weather|water|foliage|terrain)\b/iu,'world'],
  [/\bvoxel\w*\b/iu,'voxel'],
  [/\b(?:npc|npcs)\b/iu,'characters'],
  [/\b(?:fps|first.person shooter|shooter)\b/iu,'shooter combat'],
  [/\b(?:side.?scroller|platformer)\b/iu,'scroll'],
  [/\b(?:life sim\w*|simulated lives)\b/iu,'life'],
  [/\b(?:rpg|role.playing|mmorpg)\b/iu,'quest'],
  [/\b(?:stealth|infiltration)\b/iu,'stealth'],
  [/\b(?:online|multiplayer|mmorpg|mmo)\b/iu,'online'],
  [/\b(?:lip.?sync|dub\w*)\b/iu,'sync']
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
  const build=['camera','take','cel','animate','play','systems','teach','cut',...finish];
  for(const [match,steps] of cues)if(match.test(brief))for(const key of steps.split(' '))insert(key,
    key==='direction'||key==='grade'?['wardrobe','board','draw','model',...build]:build);
  for(const key of recommended)insert(key,key.endsWith('-release-specialist')?['deliver','launch']:build);
  return list;
}

// A rehearsal ends with an observable check. It is an editable suggestion,
// never an alternative way to dispatch agents or replace a project plan.
const take=(title,keys,check)=>({title,steps:keys.split(' '),check});
const focus={
  game:take('Try one game loop','@gameplay-designer systems @playability-specialist','Can someone earn a reward, spend it and reach the goal from a fresh start?'),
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
  feature:take('Stage a 3D performance','@rigging-specialist animate @cinematographer','Check the silhouette from the final camera. Do planted feet stay still as the weight shifts?'),
  adaptation:take('Follow one beat across formats','@prose-writer board play','Can a reader, a viewer and a player each discover the same clue, even if the film is skipped?'),
  other:take('Explore one idea','@dreamer spark @independent-evidence-reviewer','Which assumption could change your mind? Make the smallest thing that would settle it.')
};
const topics=[
  [/\b(?:npcs?|dialogue)\b/iu,take('Try a second conversation','@npc-writer characters @test-engineer','Choose a reply and come back. Does the character remember only what they heard?')],
  [/\b(?:craft\w*|recipes?|economy|progression)\b/iu,take('Play a recipe','@crafting-designer systems @game-economy-designer','Can you craft the item and still finish? Repeat the trade to check for free rewards.')],
  [/\b(?:stealth|infiltration)\b/iu,take('Cross one sightline','@level-designer stealth @playability-specialist','Can you predict when the guard will spot you and recover after a mistake?')],
  [/\b(?:combat|shooter|enemies|boss)\b/iu,take('Read an attack','@encounter-designer combat @playability-specialist','Mute the sound. Can a new player see the warning, respond in time and try again?')],
  [/\b(?:voxel|voxels)\b/iu,take('Change one block','@level-designer voxel @test-engineer','Remove a block at a chunk boundary. Does the path stay open after a reload?')]
];
export function firstPass(kind,brief){
  if(kind==='game')for(const [pattern,pass] of topics)if(pattern.test(brief))return pass;
  return focus[kind];
}
