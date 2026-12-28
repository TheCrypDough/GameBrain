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
  feature:     `${opening} direction wardrobe board model creature camera animate sound cut ${close}`,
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
