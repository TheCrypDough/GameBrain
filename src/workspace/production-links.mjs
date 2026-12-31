import {workflows} from './workflows.mjs';
import {productionRoute} from './production-route.mjs';

// Use a named output from the preceding work. Each team
// declares its core output in the three-step route. Individual assignments
// supply one craft decision and a handoff in their own words.
function offer(row){
  if(row.key.startsWith('@')){
    const selected=row.plan?.need?.type;
    if(selected==='make'||selected==='choice'){
      const field=selected==='make'?'material':'pick';
      return row.options.filter(o=>o.role===row.key.slice(1)&&o.field===field);
    }
    const result=row.options.find(o=>o.role===row.key.slice(1)&&!['check','handoff'].includes(o.field));
    const next=row.options.find(o=>o.role===row.key.slice(1)&&o.field==='handoff');
    return result&&next?[result,next]:[];
  }
  const route=productionRoute(row.key);
  if(!route)return [];
  const fields=route.answers.map(field=>row.options.find(o=>o.role===route.owner&&o.field===field));
  return fields.every(Boolean)?fields:[];
}

// In a longer production, a department can work from the most relevant
// earlier decision even when the step directly above it belongs elsewhere.
// Lists run in priority order. A group name refers to its most recent crew.
const sources={
  printmark:'wardrobe drape @fashion-and-costume-designer @film-director',
  capturemove:'acting @rigging-specialist @gameplay-animator',
  reframe:'@film-director cut board',
  clue:'reframe @gameplay-designer narrative',
  toonacting:'@character-designer direction',
  animecut:'@storyboard-artist direction',
  featurepose:'@character-development-specialist direction',
  platefit:'@cinematographer direction',
  futurekit:'@production-designer direction',
  claytake:'@prop-artist direction',
  vstage:'@film-director direction',
  spritegrid:'@character-designer direction',
  lowmesh:'@concept-artist direction',
  paperjoint:'@character-designer direction',
  titlemove:'@editor direction',
  squad:'@map-designer design',
  tactics:'@level-designer design',
  puzzle:'@gameplay-designer design',
  survival:'@level-designer design',
  runmap:'@map-designer design',
  racing:'@level-designer design',
  meeting:'@main-studio-agent @dreamer spark',
  schedule:'@production-coordinator meeting design',
  spark:'@dreamer meeting',
  design:'@gameplay-designer @audience-researcher narrative spark',
  lore:'@worldbuilding-specialist spark fiction',
  fiction:'@prose-writer @character-development-specialist lore narrative',
  adaptation:'fiction lore',
  narrative:'@storyline-specialist adaptation lore fiction',
  npcreply:'quest characters @game-writer',
  quest:'characters narrative lore design',
  characters:'@npc-writer @character-development-specialist narrative lore board',
  companion:'characters @npc-behavior-engineer quest',
  systems:'@progression-designer @crafting-designer design',
  combat:'@action-combat-designer @monsters-and-enemies-designer design',
  shooter:'combat input design',
  sprites:'draw cel @character-development-specialist',
  scroll:'layout input design sprites',
  life:'characters systems design',
  stealth:'layout input design',
  online:'@multiplayer-engineer @gameplay-systems-engineer design',
  ongoing:'online @world-streaming-engineer',
  layout:'@level-designer @map-designer habitat world design',
  world:'lore habitat design',
  city:'world lore',
  habitat:'world city lore',
  scouting:'habitat layout board',
  flyover:'scouting habitat world',
  simulation:'world layout design',
  voxel:'layout world design',
  spatial:'@xr-interaction-designer design spark',
  input:'@gameplay-designer spatial design',
  interface:'input play design',
  teach:'interface input design',
  play:'payoff board narrative design',
  takeover:'staging board play',
  payoff:'takeover play narrative',
  intercut:'payoff takeover play',
  board:'@screenwriter narrative campaign adaptation fiction @storyline-specialist spark',
  camera:'scouting board staging flyover',
  take:'camera board',
  staging:'animate coverage scouting board',
  coverage:'staging scouting board',
  cut:'intercut coverage take duet cel board sound',
  wardrobe:'@fashion-and-costume-designer @casting-director direction portrait @screenwriter',
  drape:'wardrobe model',
  model:'draw wardrobe direction board',
  creature:'model portrait',
  facekey:'@film-director posecrew acting portrait',
  posecrew:'@film-director acting portrait',
  '@gameplay-animator':'posecrew',
  finishcel:'@cel-animator cel duet draw',
  framecamera:'@animation-layout-artist multiplane staging camera',
  multiplane:'@film-director finishcel cel duet board',
  '@editor':'finishcel framecamera facekey',
  '@controls-designer':'multiplane',
  acting:'@film-director direction portrait board',
  creaturemotion:'@monsters-and-enemies-designer creature model',
  '@animator':'creaturemotion',
  animate:'@rigging-specialist acting creature drape model board',
  direction:'spark @concept-artist lore',
  grade:'direction staging take',
  designsheet:'@concept-artist direction @production-designer lore',
  '@character-modeler':'designsheet',
  '@lighting-artist':'designsheet',
  lookdev:'grade direction wardrobe',
  realism:'lookdev grade direction',
  portrait:'realism @character-development-specialist direction',
  draw:'board direction wardrobe',
  duet:'@animation-layout-artist cel draw board',
  cel:'draw board',
  sourcing:'direction board design',
  miniature:'model direction board',
  pixel:'draw direction board',
  sound:'@voice-specialist dubbing characters take duet cel board',
  soundpost:'@film-director sound soundscape cut',
  soundscape:'sound scouting world',
  score:'cut board sound',
  dubbing:'sync coverage characters @voice-specialist',
  sync:'@voice-specialist characters staging',
  languages:'dubbing characters cut',
  trailer:'campaign cut board',
  campaign:'@audience-researcher proof cut design',
  proof:'@test-engineer @playability-specialist cut Engines Play',
  deliver:'proof @independent-evidence-reviewer @playability-specialist Platforms cut',
  launch:'deliver campaign trailer proof @publishing-coordinator',
  debug:'@test-engineer proof Engines',
  research:'debug @documentation-researcher',
  automate:'research Engines',
  engine:'simulation world design',
  Engines:'@documentation-researcher @gameplay-systems-engineer layout Play design',
  Platforms:'Engines proof @release-distribution-lead deliver',
  '@audience-researcher':'spark meeting',
  '@gameplay-systems-engineer':'payoff layout design Play',
  '@gameplay-designer':'board design',
  '@voice-specialist':'@casting-director characters board',
  '@rigging-specialist':'creature model',
  '@character-development-specialist':'lore fiction',
  '@screenwriter':'narrative fiction lore spark',
  '@world-streaming-engineer':'online world',
  '@test-engineer':'Build Engines companion Play characters',
  '@performance-qa-specialist':'ongoing Engines simulation',
  '@playability-specialist':'payoff play companion teach input soundpost acting Play',
  '@accessibility-qa-specialist':'interface input spatial',
  '@independent-evidence-reviewer':'proof Engines Platforms',
  '@publishing-coordinator':'@prose-writer deliver',
  '@narrative-continuity-specialist':'play @storyline-specialist narrative lore',
  '@asset-rights-specialist':'sourcing campaign'
};

const group=key=>workflows.get(key)?.group;
function previous(rows,target){
  const recipe=productionRoute(target.key);
  const preferred=sources[target.key]??sources[group(target.key)]??'';
  const priority=[...preferred.split(' ').filter(Boolean),...(recipe?['@'+recipe.start]:[])];
  const earlier=rows.slice(0,target.position-1).reverse();
  for(const match of priority){
    const row=earlier.find(source=>source.key===match||group(source.key)===match);
    if(row)return row;
  }
  // For a custom order with no known pairing, respect the creator's order.
  return earlier[0];
}

// A choice belongs with its consequence. Falling back to just one
// branch of a proposed decision would change what the next team sees.
const paired=new Set(['clue','characters','payoff','takeover','quest','npcreply','intercut']);
function selectAnswers(source,plan,fits){
  const fields=offer(source);
  if(!fields.length)return;
  if(fits(plan,fields))return fields;
  // When the prompt and both outcomes would crowd out a long brief,
  // preserve the contrast the next editor needs to see.
  if(source.key==='clue'){
    const endings=fields.filter(f=>f.field==='found'||f.field==='missed');
    if(endings.length===2&&fits(plan,endings))return endings;
  }
  if(paired.has(source.key))return;
  const one=fields.find(field=>fits(plan,[field]));
  if(one)return [one];
}

export function productionLinks(rows,fits){
  if(rows.length<2||rows.some(row=>!row.stamp))return;
  const links=[];
  for(const row of rows.slice(1)){
    if(!row.receive)return;
    const from=previous(rows,row);
    const fields=selectAnswers(from,row.plan,fits);
    if(!fields)return;
    links.push({position:from.position,fields:fields.map(({role,field})=>({role,field}))});
  }
  return {links,why:'Review the proposed handoffs. Steps that use the same earlier answer can start together. You can change any source or let a team work independently.'};
}
