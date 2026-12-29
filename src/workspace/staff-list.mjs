import {identifySpecialists} from '../crew-matches.mjs';
import {normalized} from '../crew-search.mjs';

// These are short labels people put on a staffing sheet. Do not change
// which roles are automatically called by an existing project brief.
const shorthand={
  'live-ai-character-engineer':['ai npc','ai npcs','live ai npcs','live ai','live characters'],
  'animator':['3d animation'],
  'ui-ux-designer':['ui','ux'],
  'gdd-specialist':['bmad'],
  'platform-integration-specialist':['game dev platform','game platforms'],
  'documentation-researcher':['engine documentation','engine docs']
};

// Suggestions never appoint someone. Keep the role that prompted each
// invitation visible and let the creator decide if the jobs are separate.
const related={
  'npc-behavior-engineer':['npc-writer','live-ai-character-engineer'],
  'npc-writer':['dialogue-specialist','npc-behavior-engineer'],
  'live-ai-character-engineer':['npc-behavior-engineer','npc-writer'],
  'creative-director':['film-director','overall-design-specialist'],
  'producer-coordinator':['production-coordinator','project-lead'],
  'game-writer':['screenwriter','prose-writer','narrative-continuity-specialist'],
  'storyline-specialist':['narrative-systems-designer','quest-writer'],
  'animator':['cel-animator','animation-layout-artist','rigging-specialist'],
  'cartoon-performance-animator':['cel-animator','animation-checker'],
  'anime-episode-director':['animation-layout-artist','cel-animator'],
  'feature-animation-director':['animation-supervisor','animator'],
  'photoreal-integration-supervisor':['lighting-artist','compositor'],
  'futurist-designer':['concept-artist','environment-artist'],
  'stop-motion-animator':['continuity-editor','lighting-artist'],
  'virtual-production-supervisor':['cinematographer','lighting-artist'],
  'pixel-artist':['2d-artist','animation-checker'],
  'low-poly-artist':['rendering-and-shader-specialist','performance-qa-specialist'],
  'paper-cutout-animator':['rigging-specialist','compositor'],
  'motion-graphics-designer':['accessibility-specialist','editor'],
  'cel-animator':['animation-layout-artist','compositor'],
  'animation-layout-artist':['cel-animator','storyboard-artist'],
  'lighting-artist':['texture-and-materials-artist','rendering-and-shader-specialist','cinematographer'],
  'art-assets-lead':['concept-artist','2d-artist','3d-modeler'],
  'voice-specialist':['casting-director','dialogue-performance-director'],
  'lip-sync-timing-specialist':['lip-sync-implementation-specialist'],
  'music-specialist':['score-composer','audio-mixer'],
  'editor':['continuity-editor','compositor','colorist'],
  'free-asset-scout':['asset-librarian','asset-rights-specialist'],
  'character-development-specialist':['character-modeler','fashion-and-costume-designer'],
  'gdd-specialist':['gameplay-designer','mechanics-designer'],
  'gameplay-designer':['gameplay-systems-engineer','playability-specialist'],
  'multiplayer-engineer':['online-services-engineer','live-operations-engineer'],
  'mmorpg-specialist':['world-streaming-engineer','game-economy-designer','multiplayer-engineer'],
  'marketing-audience-lead':['audience-researcher','trailer-and-shorts-producer','launch-producer'],
  'qa-playtest-lead':['test-engineer','performance-qa-specialist','independent-evidence-reviewer'],
  'ui-ux-designer':['accessibility-specialist','input-and-readability-specialist'],
  'platform-integration-specialist':['packaging-specialist','localization-specialist'],
  'test-engineer':['debugging-specialist','accessibility-qa-specialist'],
  'physics-engineer':['cloth-and-deformation-specialist','water-simulation-specialist','wind-systems-specialist'],
  'geospatial-mapping-specialist':['terrain-generation-specialist','city-generation-specialist','asset-rights-specialist']
};

export function invitations(ids,omitted){
  const picks=new Map();
  for(const role of ids)
    for(const id of related[role]??[])
      if(!ids.has(id)&&!omitted.has(id)&&!picks.has(id))picks.set(id,role);
  return picks;
}

export function readList(value,terms){
  const lines=value.split(/\r\n?|\n/u).map(line=>line.trim()).filter(Boolean);
  if(!lines.length)throw Error('Paste a list or choose people by department.');
  if(value.length>24000||lines.length>300||lines.some(line=>line.length>600))
    throw Error('Use up to 300 lines of 600 characters each and 24,000 characters in total.');
  const phrases=terms.phrases.map(([id,words])=>[id,words.concat((shorthand[id]??[]).map(normalized))]);
  const rows=[],ids=new Set(),omitted=new Set();
  for(const line of lines){
    const found=identifySpecialists(line,{...terms,phrases});
    const hits=[...found.matches,...found.namedLeads,...found.reviews];
    rows.push({line,hits,skipped:found.omitted});
    for(const id of found.omitted)omitted.add(id);
    for(const id of hits)ids.add(id);
  }
  for(const id of omitted)ids.delete(id);
  return {rows,ids,omitted};
}
