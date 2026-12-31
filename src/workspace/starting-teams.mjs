// Keep each starting order tied to real catalog IDs. Selecting one only
// edits the private lineup. The creator supplies every production brief.
import {styleTeams} from './style-teams.mjs';
import {genreTeams} from './genre-teams.mjs';

export function startingTeams(workflows){
  const choices=[];
  let group;
  function team(key,kind,title,order,ask,check,terms=[]){
    choices.push({key,kind,title,group,steps:order.split(' '),ask,check,terms});
  }

  group='Story & cast';
  team('return','game','Meet a character who remembers you',
    '@npc-writer characters companion @playability-specialist',
    'Who needs a promise, and what changes if you keep it?',
    'Choose Try scene after both teams finish. Leave, return and check that the greeting changes only when the promise is kept.');
  team('universe','book','Build a world with rules',
    '@dreamer spark @worldbuilding-specialist lore @narrative-continuity-specialist',
    'What is impossible here, and who would try it anyway?',
    'Test a tempting exception against the rule and decide what becomes canon.');
  team('adapt','adaptation','Take a page into film and play',
    '@prose-writer fiction adaptation narrative board @continuity-editor',
    'Which passage should become a shot, and where does control change hands?',
    'Compare the first image, the first playable verb and the fact both must preserve.');
  team('arc','series','Plan a season of reveals',
    '@character-development-specialist @storyline-specialist narrative @cutaway-and-sequence-planner @continuity-editor',
    'Whose goal changes, and which clue should only make sense later?',
    'Read the reveal with the clue removed. Restore the clue if the reveal stops making sense.');
  team('npcreply','game','Direct a quest conversation',
    '@game-writer npcreply @playability-specialist',
    'How should the keeper react when the player reconsiders? What does the ally see differently?',
    'Rehearse the words and expressions, recruit the ally and return after both choices.');
  team('quest','game','Give a quest two real consequences',
    '@rpg-specialist characters quest @quest-writer @narrative-systems-designer',
    'What would make each answer cost something different?',
    'Play both paths in Quest and compare what the player can do next.');
  team('speak','film','Cast voices and time a line',
    '@casting-director @voice-specialist sync dubbing @dialogue-performance-director',
    'Who speaks, how do they feel, and where is the pause?',
    'Try an authorized recording on Film stage. Compare the mouth at the pause and on the last consonant.');
  team('character','feature','Cast, style and dress an actor',
    '@character-development-specialist portrait @fashion-and-costume-designer wardrobe @makeup-designer',
    'Who is the actor playing and what has just happened to them?',
    'Check the silhouette and face in a wide shot and a close shot.');
  group='Film & animation';
  team('designsheet','feature','Design a character and their world',
    '@concept-artist designsheet @character-modeler @lighting-artist',
    'Who lives here, what do they handle, and how should it look when the viewer takes control?',
    'Compare the close-up and the player view without color. Keep a clear silhouette, destination and prop state.');
  team('duet','animation','Animate an exchange between two characters',
    '@storyboard-artist board @animation-layout-artist duet @continuity-editor',
    'Who acts first? How should the partner respond, and when should the camera catch it?',
    'In Cel Studio try the team performance. Pause at the change, adjust the reaction and add the drawings.');
  team('cel','animation','Animate a cartoon or anime beat',
    '@storyboard-artist board draw cel @cel-animator',
    'What changes between the first and last pose? Name the drawing style.',
    'Try the key poses in Cel studio. Watch once with sound off and check the action reads.');
  team('facekey','feature','Direct a change of expression',
    '@film-director facekey @editor',
    'What feeling should show through? Who needs to miss it, and when?',
    'Try the reaction in close-up. Play through the next cut and check whether the audience can catch it.');
  team('posecrew','feature','Shape one 3D pose',
    '@film-director posecrew @gameplay-animator',
    'What should the actor notice, where should they look and which contact matters most?',
    'Compare eyes and hands at the chosen frame. Play through it once and check the next action.');
  team('finishcel','animation','Finish a hand-drawn shot',
    '@cel-animator finishcel @editor',
    'Which pose, contact or hold is fixed? What line, fill or effect needs another pass?',
    'Check the hold and outline in Cel Studio. Flip through the neighboring drawings and compare the cut.');
  team('framecamera','feature','Put a camera move on a key',
    '@animation-layout-artist framecamera @editor',
    'Which subject should hold the eye and which layer should pass in front?',
    'Open Multiplane Studio and compare the move against the original. Scrub across the key before saving.');
  team('multiplane','animation','Hand a layered shot to a player',
    '@film-director multiplane @controls-designer',
    'Where will the camera move and on which pose should the player take over?',
    'Save a take in Multiplane Studio. Choose Hand control to a player. Try each exit, then skip the opening.');
  team('acting','feature','Direct a change of mind',
    '@film-director acting @playability-specialist',
    'What thought changes the performance, what stays still and when can the player interrupt?',
    'Mute the line. Watch the eyes, then try the gesture as a silhouette. Check the first input after skipping.');
  team('creaturemotion','feature','Give a creature a gait and a signal',
    '@monsters-and-enemies-designer creaturemotion @animator',
    'What sort of body does this performer have, what does it want and what warns the audience?',
    'Count supports through the approach. Check the warning once with no sound and once with an interrupted contact.');
  team('feature','feature','Direct a stylized 3D performance',
    '@concept-artist direction model creature animate staging',
    'What should the face, hands and silhouette tell us without words?',
    'Try the motion in Performance Studio, then check the same beat from the camera on Film stage.');
  team('fabric','feature','Rig a moving costume',
    '@fashion-and-costume-designer wardrobe drape @rigging-specialist animate @blender-build-specialist',
    'Describe the garment, wind and movement most likely to cause a collision.',
    'Try the garment in Performance Studio. Inspect the shoulder, knee and hem in motion.');
  team('miniature','stopmotion','Plan stop motion on a tiny set',
    'direction model miniature @animation-layout-artist @cinematographer',
    'What is the scale, material and smallest visible movement?',
    'Check two adjacent poses for scale drift and an unplanned lighting change.');
  team('location','film','Shoot a scene out in the world',
    '@film-director habitat scouting staging coverage @continuity-editor',
    'Who enters, what draws their eye and what terrain surrounds them?',
    'Scout a stop in Landscape. Check screen direction on Film stage before reversing the angle.');
  team('printmark','interactive','Turn a costume detail into a signal',
    '@fashion-and-costume-designer printmark @playability-specialist',
    'What moves under the emblem, and what happens when the player touches it or waits?',
    'Track a seam, preview the print, and try answering or waiting on the smallest screen.',
    ['bloodshot','emblem','cloth','pin artwork','playable print','surface tracking']);
  team('capturemove','interactive','Carry a recorded gesture into play',
    '@movement-director capturemove @gameplay-animator',
    'Which movement should still be recognizable after the player takes control?',
    'Trace one cleared clip. Compare the joint the crew flagged, then watch and skip the same shot.',
    ['bloodshot','gesture','mocap','motion capture','body tracking']);
  team('bloodshot','interactive','Turn a film shot into a playable choice',
    '@film-director reframe clue @playability-specialist',
    'What should the camera follow, what can the player spot, and what will change if they miss it?',
    'Try the proposed framing and both outcomes. Confirm the moving camera leaves enough time to act.',
    ['bloodshot','crop','reframe','tracking','playable detail']),
  team('camera','film','Block a camera move in Blender',
    '@screenwriter board camera @blender-camera-and-shots-specialist @editor',
    'What should the audience discover when the camera moves?',
    'Compare the starting frame, reveal and last frame with the editor. Check the camera in Blender.');
  team('take','short','Plan a generated shot and its cutaway',
    '@screenwriter board camera take @cutaway-and-sequence-planner cut',
    'What changes in the shot, and what must stay fixed across takes?',
    'Review the proposed take and edit point before using any generation service.');
  team('soundpost','film','Finish sound for a film or a game',
    '@film-director soundpost @playability-specialist',
    'Which word or sound changes what we know? What should the listener hear after a turn?',
    'Try the cue in mono and on a quiet screen. Protect the performance and check whether the visual cue still works.');
  team('sound','film','Build sound around a cut',
    '@narrator sound soundscape score @audio-mixer',
    'Where should we hear a breath, a sound cue, music or silence?',
    'Compare the cut muted and with authorized audio. Listen for masked words.');
  team('finish','film','Edit a sequence for release',
    '@editor cut @compositor grade @colorist @film-delivery-specialist',
    'Which moment should land, and which screen is the audience watching?',
    'Check continuity through the cut and inspect both dark and bright detail on the target screen.');
  team('play','interactive','Hand a film to the player',
    '@film-director staging takeover payoff intercut @playable-film-assembly-specialist',
    'Where does control pass to the viewer? Which later shot should remember the choice?',
    'Play through once, then skip the cut. Check control and the next consequence both ways.');
  team('resume','interactive','Return control after a cutscene',
    '@screenwriter board play input @playability-specialist',
    'What is the last image, and what should the player do as soon as it ends?',
    'Compare watching with skipping. Check the first input, camera direction and objective.');
  group='Game design';
  team('first','game','Design the first minute',
    '@gameplay-designer design input interface teach @playability-specialist',
    'What can a new player do immediately, and how will they know it worked?',
    'Ask someone to play without instructions. Watch what they try first.');
  team('combat','game','Build a readable fight',
    '@monsters-and-enemies-designer @fictional-attacks-and-weaponry-designer @action-combat-designer combat @playability-specialist',
    'What warns the player before an enemy acts, and how can they respond?',
    'Try Combat at half speed. Check the warning lands before the response window.');
  for(const row of genreTeams)team(row.key,'game',row.title,row.order,row.ask,row.check);
  team('shooter','game','Build a first-person course',
    '@first-person-shooter-specialist design input shooter @accessibility-qa-specialist',
    'What is the objective and how should moving and aiming feel?',
    'Try the course on keyboard and touch. Compare how long it takes to aim and recover.');
  team('playhero','game','Draw and play a cartoon or anime hero',
    '@character-development-specialist draw sprites scroll @playability-specialist',
    'What does the character want and how will a player recognize a jump?',
    'Try the team directions. Save the actions, play a level and watch the landing at game size.');
  team('scroll','game','Make a side-scrolling level',
    '@sidescroller-specialist @level-designer layout scroll @playability-specialist',
    'What does the first jump teach and where is the first safe landing?',
    'Try the opening in Level Studio and recover from a missed jump.');
  team('stealth','game','Design a stealth infiltration',
    '@stealth-action-specialist @map-designer layout stealth @playability-specialist',
    'Where can you hide, and how can you recover after being seen?',
    'Test the quiet route, then trigger an alert and escape without restarting.');
  team('life','game','Simulate an everyday routine',
    '@3d-life-simulation-specialist characters systems life @player-researcher',
    'Which need competes with a relationship over the course of one day?',
    'Run a day in Life sim. Change one choice and compare who the character meets.');
  team('craft','game','Balance progression and crafting',
    '@mechanics-designer @crafting-designer @progression-designer systems @game-economy-designer',
    'What can a beginner make, and what should they earn by the third attempt?',
    'In Systems Lab compare a new player and a returning player using the same recipe.');
  team('mmo','mmo','Plan a persistent multiplayer world',
    '@mmorpg-specialist design @database-engineer online @world-streaming-engineer ongoing',
    'What should a party share after disconnecting and joining again?',
    'Check the shared state, recovery rule and event reset before attempting a load test.');
  team('party','game','Play together and reconnect',
    '@gameplay-systems-engineer @multiplayer-engineer online @online-services-engineer @test-engineer',
    'Who owns shared progress and what happens when one player leaves?',
    'Inspect the party state before and after a reconnect. Check that a reward is granted once.');
  team('spatial','ar','Plan an AR or VR interaction',
    '@xr-interaction-designer spatial input @accessibility-specialist @performance-qa-specialist',
    'What can someone reach or manipulate, and how much space do they need?',
    'Check a seated alternative and the tracking-loss fallback on the intended device.');
  group='World & art';
  team('look','feature','Find a visual language',
    '@inspiration-researcher @concept-artist direction grade lookdev @color-gradients-specialist',
    'What should we feel? Describe the medium, era, light and palette.',
    'Try the palette in Look Studio. Compare one subject in a bright and a dark scene.');
  team('real','film','Match a photographed world',
    '@lighting-artist direction lookdev realism portrait @rendering-and-shader-specialist',
    'What should feel hyperreal, and what approved reference sets the scale?',
    'Match contact shadows, lens and texture scale before adding surface detail.');
  team('places','game','Rebuild a place as a playable set',
    '@geospatial-mapping-specialist world city habitat scouting @map-designer',
    'Where can people walk? Identify what you have permission to use and what must be invented.',
    'Mark measured and inferred features separately. Check a doorway and the route from the street.');
  team('weather','game','Simulate weather and water',
    '@terrain-generation-specialist world simulation @wind-systems-specialist @foliage-physics-specialist habitat',
    'What landform, wind and weather should shape the route?',
    'Try the scene in Landscape. Compare canopy motion, waves and visibility from one stop.');
  team('flight','film','Film a landscape from the air',
    '@world-model-and-backdrop-specialist habitat scouting flyover @cinematographer',
    'What must be visible at takeoff, during the turn and at the final stop?',
    'Play the route in Landscape before exporting the movie. Check for clipped trees and missed landmarks.');
  team('voxel','game','Sculpt a voxel world',
    '@voxel-specialist world layout voxel @level-designer',
    'What can the player build, remove and climb?',
    'Test a blocked path, then open it with one edit and try again.');
  team('assets','game','Find free assets and prepare a model',
    '@free-asset-scout sourcing @asset-rights-specialist model @asset-import-and-performance-specialist',
    'What model or texture is missing? State its target size, use and license needs.',
    'Open the source license, record attribution and inspect scale after import.');
  team('sprites','game','Draw sprites, tiles and icons',
    '@2d-artist draw pixel @icon-artist @menu-and-hud-specialist',
    'What must still be readable at the smallest size?',
    'Compare a sprite in motion and a transparent icon over light and dark backgrounds.');
  group='Visual styles';
  for(const row of styleTeams)team(row.key,row.kind,row.title,row.order,row.ask,row.check,row.terms);

  group='Production & release';
  team('studio','other','Run a production meeting',
    '@main-studio-agent meeting @producer-coordinator schedule @project-lead',
    'What should we finish first, and which decision must stay with you?',
    'Check the owner, deliverable and acceptance decision for each department.');
  team('build','game','Plan an editor change',
    '@gdd-specialist design engine @editor-automation-specialist automate @test-engineer',
    'Which engine, version and editor action should change? Describe the current behavior.',
    'Check the proposed change in a disposable project copy with an undo step.');
  team('fix','game','Investigate a bug or workaround',
    '@documentation-researcher research @open-source-scout @debugging-specialist debug @independent-evidence-reviewer',
    'What fails, on which version and with what steps? Leave out secrets.',
    'Compare forum advice with primary documentation. Repeat the smallest failing case before and after the fix.');
  team('review','game','Review playability and improve it',
    '@playability-specialist @player-researcher proof @independent-evidence-reviewer @production-coordinator',
    'Where do players get stuck? What would count as improvement?',
    'Send the evidence for judgment. Try one proposed change and compare the same play test.');
  team('access','game','Adapt controls and menus',
    '@controls-designer input interface @menu-and-hud-specialist languages @accessibility-qa-specialist',
    'Which action must work on a second device or in a second language?',
    'Test without sound, with alternate controls and with the longest translated label.');
  team('trailer','trailer','Cut a launch trailer',
    '@audience-researcher campaign board cut trailer @trailer-and-shorts-producer',
    'Who needs to care in the first two seconds, and what can you actually show?',
    'Compare both openings muted and check that every claim is visible in the footage.');
  team('ad','ad','Plan a campaign and its first ad',
    '@positioning-strategist campaign trailer @social-media-specialist launch @campaign-analyst',
    'Who should see the ad, and what action should they take?',
    'Check the promise against the work, then agree on one measure of response.');
  team('steam','game','Prepare a Steam store page',
    '@audience-researcher campaign @store-copywriter steam-release-specialist @publishing-coordinator',
    'What does a player actually do, and what is ready to demonstrate?',
    'Compare store text with the current build and list missing captures before publishing.');
  team('mobile','game','Review iOS and Android delivery',
    '@platform-integration-specialist input ios-release-specialist android-release-specialist @performance-qa-specialist',
    'What devices and frame rate matter, and what must work offline?',
    'Compare both device plans, controls and recovery checks before signing any build.');
  team('launch','game','Prepare a launch and community follow-up',
    '@launch-producer proof deliver launch @creator-relations-specialist @community-lead',
    'Which version, audience and distribution channels are in scope?',
    'Check the release candidate, announcement and feedback owner. Publishing remains a separate decision.');

  // Use the same specialist, engine and platform labels as the active roster.
  for(const w of workflows){
    group=w.group;
    if(group==='Engines')team(w.key,'game',w.title,
      `@gameplay-systems-engineer ${w.key} @editor-automation-specialist @test-engineer`,
      'Which installed version, target device and visible interaction should we check?',w.test);
    if(group==='Platforms')team(w.key,'game',w.title,
      `@release-distribution-lead ${w.key} @packaging-specialist @performance-qa-specialist`,
      'Which build, audience and target hardware should the release team check?',w.test);
  }
  return choices;
}
