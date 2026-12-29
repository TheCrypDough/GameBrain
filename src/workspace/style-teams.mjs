import {formatHints,positivePitch} from './screen.mjs';

// The same style names drive the directory, first rehearsal, workflow search and Look studio.
export const styleTeams=[
  {key:'toonacting',style:'cartoon',kind:'animation',role:'cartoon-performance-animator',
    title:'Time a cartoon reaction',
    terms:['cartoon acting','cartoon animation','cartoon animator','cartoons','squash and stretch','rubber hose','cartoon'],
    order:'@character-designer toonacting @animation-supervisor',
    ask:'What causes the double take, and what part of the body must stay planted?',
    check:'Watch once in silence. Find the instant the character understands and check the contact through the stretch.'},
  {key:'animecut',style:'anime',kind:'animation',role:'anime-episode-director',
    title:'Direct an anime cut',
    terms:['anime direction','anime','anime episode','anime animation','sakuga','limited animation'],
    order:'@storyboard-artist animecut @film-director',
    ask:'Which expression or action deserves new drawings, and where can the scene hold?',
    check:'Count drawings separately from exposures. Play the cut without effects and identify the turn.'},
  {key:'featurepose',style:'feature',kind:'feature',role:'feature-animation-director',
    title:'Stage a change of mind in 3D',
    terms:['feature animation','animated feature','stylized 3d','feature quality animation','3d character animation','family animation','pixar','pixar style','pixar like','stylised 3d','animated family film'],
    order:'@character-development-specialist featurepose @animation-supervisor',
    ask:'What changes in the character’s mind before the body moves?',
    check:'Play without speech. Check the decision in stepped and smooth playback and mark the first drifting contact.'},
  {key:'platefit',style:'realism',kind:'film',role:'photoreal-integration-supervisor',
    title:'Ground a render in live footage',
    terms:['photoreal integration','hyperrealism','hyperreal','photorealism','photoreal','live action composite','hyper realistic','photorealistic','hyperrealistic','photographic realism'],
    order:'@cinematographer platefit @continuity-editor',
    ask:'What should feel physically present, and which plate detail can prove it?',
    check:'Compare near and far anchors on the first, middle and last frames. Check the contact and occluding edge at speed.'},
  {key:'futurekit',style:'future',kind:'other',role:'futurist-designer',
    title:'Design a future people can live in',
    terms:['futurist design','futurism','futuristic','future city','future tech','science fiction design','sci fi design','sci fi world'],
    order:'@production-designer futurekit @overall-design-specialist',
    ask:'What routine changed in this future, and how do people recognize a working machine?',
    check:'Remove signs and glow. Find the working part and identify the one place where the rule breaks.'},
  {key:'claytake',style:'clay',kind:'stopmotion',role:'stop-motion-animator',
    title:'Shoot a stop-motion gesture',
    terms:['stop motion animation','stop motion','stopmotion','claymation','clay animation','puppet animation'],
    order:'@prop-artist claytake @continuity-editor',
    ask:'What must move, what can be replaced, and where could a shoot pause?',
    check:'Pause on a swap. Rebuild the pose from the record and compare the puppet, light and static corners.'},
  {key:'vstage',style:'cinema',kind:'film',role:'virtual-production-supervisor',
    title:'Rehearse a virtual set',
    terms:['virtual production','led volume','in camera vfx','icvfx','tracked camera','virtual set'],
    order:'@film-director vstage @cinematographer',
    ask:'Where should the physical set end, and what move will reveal the join?',
    check:'Compare the join at rest and on a reversal. Inspect all four corners at the widest view.'},
  {key:'spritegrid',style:'pixel',kind:'game',role:'pixel-artist',
    title:'Animate a pixel sprite without shimmer',
    terms:['pixel artist','pixel art','pixel animation','pixel sprites','retro sprites','pixelart'],
    order:'@character-designer spritegrid @playability-specialist',
    ask:'What action must be obvious on both light and dark tiles at actual size?',
    check:'Watch at 1x and an integer scale. Check a planted pixel and the action cue against both tile sets.'},
  {key:'lowmesh',style:'lowpoly',kind:'game',role:'low-poly-artist',
    title:'Shape a low-poly model',
    terms:['low poly artist','low poly','lowpoly','faceted art','low polygon','faceted modeling'],
    order:'@concept-artist lowmesh @performance-qa-specialist',
    ask:'Which details tell the player what this object is from across the map?',
    check:'Rotate a neutral light across the mesh. Compare the silhouette on both sides of a distance switch.'},
  {key:'paperjoint',style:'cutout',kind:'animation',role:'paper-cutout-animator',
    title:'Rig a paper cutout',
    terms:['paper cutout animation','cutout animation','cut out animation','paper puppet','paper cutout','cutout rig','shadow puppet','paper cutouts','cutouts','cutout'],
    order:'@character-designer paperjoint @animation-checker',
    ask:'Which parts should cross, and what seam needs to stay covered?',
    check:'Check the widest bend on a contrasting background. Reverse the crossing to inspect the original layer order.'},
  {key:'titlemove',style:'titles',kind:'ad',role:'motion-graphics-designer',
    title:'Animate titles people can read',
    terms:['motion graphics','kinetic typography','title sequence','title animation','animated titles','motion design'],
    order:'@editor titlemove @accessibility-specialist',
    ask:'Which words have to land, and what else shares the frame?',
    check:'Read once at phone size with captions and controls. Check that the static version carries the same message.'}
];

export const styleRoles=new Map(styleTeams.map(({key,role})=>[key,role]));
export const styleCues=styleTeams.map(team=>{
  const terms=[...team.terms,team.role.replaceAll('-',' ')];
  const pattern=terms.map(term=>term.replaceAll(' ','[ -]+')).join('|');
  return [new RegExp('\\b(?:'+pattern+')\\b','iu'),team];
});

// A documentary about an artist can name a craft without requesting that
// style. Use the same subject and exclusion rules as the starting lineup.
export function requestedStyles(brief,ids){
  const words=formatHints(positivePitch(brief));
  return ids.filter(id=>{
    const cue=styleCues.find(([,team])=>team.role===id);
    return !cue||cue[0].test(words);
  });
}
