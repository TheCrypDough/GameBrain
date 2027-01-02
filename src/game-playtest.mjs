import { genreRoles } from './workspace/genre-teams.mjs';

// One change, one observation. Never interpolate a map, solution, dialogue,
// credit or clue. A crew can discuss a report without access to the build.
const exercise = (title, roles, goal, check) => ({ title, roles: [...roles, 'playability-specialist'], goal, check });
const levels = {
  scroll: exercise('Try the same jump twice', ['sidescroller-specialist', 'controls-designer'],
    'Jump from a standstill. Return to the same spot and try a running start.',
    'Where did you expect to land each time? Where did you land?'),
  shooter: exercise('Find a comfortable turn', ['first-person-shooter-specialist', 'controls-designer'],
    'Aim for the same beacon twice. On the second try, lower the look speed.',
    'On which try did you overshoot or fall short?'),
  stealth: exercise('Slip past the patrol', ['stealth-action-specialist', 'npc-behavior-engineer'],
    'Follow the same route twice. Use a decoy on the second pass.',
    'When did you think you were safe? How did the patrol react?'),
  life: exercise('Miss a meeting', ['3d-life-simulation-specialist', 'npc-behavior-engineer'],
    'Make a meeting on time, then try the same day again and arrive late.',
    'What did you expect the other person to do next? What happened?'),
  voxel: exercise('Come back to a change', ['voxel-specialist', 'world-streaming-engineer'],
    'Change a block. Walk away across a boundary and come back to it.',
    'Did the block still look and feel the same underfoot?'),
  quest: exercise('Return to the quest giver', ['rpg-specialist', 'quest-writer'],
    'Follow a quest through its reward, then return to the same character.',
    'Which line or reward showed you whether they remembered your choice?')
};
const rules = {
  puzzle: ['Read the switches', 'input-and-readability-specialist',
    'Pick a switch. Predict which lamps will change before you press it.',
    'What did you predict? Which lamps actually changed?'],
  tactics: ['Trust the route preview', 'map-designer',
    'Preview a move and back out. Preview the same move again and confirm it.',
    'Where did you finish and when did the move cost you points?'],
  squad: ['Call someone back', 'onboarding-designer',
    'Try recalling a unit early, then wait for the requested number to cross.',
    'Which signal told you when to give the order? What happened next?'],
  survival: ['Count supplies on the way home', 'game-economy-designer',
    'Keep the supplies on one trip. Buy the optional item on another.',
    'When could you first tell whether you had enough to get home?'],
  runmap: ['Start another run', 'progression-designer',
    'Reach the unlock, predict what you will keep and start another run.',
    'What did you expect to keep? What carried over?'],
  racing: ['Recover a missed gate', 'controls-designer',
    'Miss a gate, reset, then cross the expected gate in order.',
    'What happened to the clock and your next target?']
};
const built = {
  encounter: exercise('Read the warning', ['monsters-and-enemies-designer', 'action-combat-designer'],
    'Watch the first attack. Replay and try to counter it as soon as you see the warning.',
    'What warned you and did you have time to respond?'),
  systems: exercise('Try a different crafting order', ['crafting-designer', 'progression-designer'],
    'Start twice with the same supplies. Change which item you make first.',
    'Which resource or limit changed what you could do next?'),
  rally: exercise('Return to the next gate', ['racing-game-specialist', 'controls-designer'],
    'Hold Go with steering assist on. Pass gate one. Try Return to gate before the next crossing. Repeat without returning.',
    'Which gate was next in each attempt? How did returning change your time?'),
  landscape: exercise('Find a landmark', ['terrain-generation-specialist', 'map-designer'],
    'Pick a stop from the air, then approach it on foot.',
    'Where did you lose or regain sight of the landmark?'),
  visit: exercise('Interrupt a conversation', ['dialogue-specialist', 'npc-behavior-engineer'],
    'Hear a reply through, then repeat the visit and interrupt it.',
    'What did the character remember when you came back?'),
  planes: exercise('Skip into the scene', ['animation-layout-artist', 'playable-film-assembly-specialist'],
    'Watch the opening and pick an exit. Skip the opening and try that same exit.',
    'What told you where to go each time?')
};
const packages = {
  'location-game': exercise('Find the last view', ['blender-camera-and-shots-specialist','controls-designer'],
    'Try Play and follow the marks. Then watch the route and choose Take control on the stairs. Try Face next or Match angle if you get lost.',
    'When did you know where to go? What helped you line up the final view?'),
  'scan-game': exercise('Find the shot', ['blender-camera-and-shots-specialist', 'controls-designer'],
    'Walk until Face mark becomes Match angle. Follow the hint by hand. Drag the picture or press I to tilt up and K to tilt down. Then try Match angle at the same spot.',
    'What did the tilt hint say? Did you see View matched both ways?'),
  'character-scene': exercise('Listen for a different reply', ['dialogue-specialist', 'character-development-specialist'],
    'Choose one line and read the reply. Try again with the other line.',
    'What changed in the reply? Did both answers sound like the same person?'),
  'radio-film': exercise('Choose a channel', ['sound-effects-designer', 'accessibility-specialist'],
    'Try the signal once with sound and again with the tones off.',
    'How did you decide which channel to pick each time?'),
  'interactive-scene': exercise('Take the cue', ['film-director', 'gameplay-animator'],
    'Try both actions at the same point in the scene. Watch the first reaction.',
    'When did you know your action had changed the ending?'),
  'branching-film': exercise('Watch and skip', ['continuity-editor', 'narrative-systems-designer'],
    'Follow one path twice. Skip the opening on the second pass.',
    'Which clue prepared you to choose, and did you still have it after Skip?'),
  harbor: exercise('Beat the tide', ['map-designer', 'onboarding-designer'],
    'Light the beacons in a different order on the second voyage.',
    'What told you how much time you had to get back to port?'),
  street: exercise('Read the street', ['map-designer', 'lighting-artist'],
    'Look for a star from the street, then check the same spot on the map.',
    'What helped you find the star in each view?'),
  environment: exercise('Test a sightline', ['environment-artist', 'lighting-artist'],
    'Choose a landmark and approach it from two directions.',
    'What made the landmark stand out or disappear on each approach?')
};
const story = exercise('Change your mind', ['narrative-continuity-specialist', 'game-writer'],
  'Watch the scene. Play it twice, choosing a different action the second time.',
  'Which consequence changed and what stayed true in both versions?');
const cut = exercise('Play through the cut', ['editor', 'playable-film-assembly-specialist'],
  'Watch the cutscene, then repeat with Skip. Try the same first move after both.',
  'What helped you tell when you had control again?');

// This help also travels to every recipient, including the final planner.
// Use known Studio controls even when a later handoff contains bad advice.
export const openingControls = 'Play starts the level. Menu appears above the level. End run and return to title restarts the file and discards the run. No menu action changes settings.';
const firstInput={
  scroll:'Press Jump and watch for takeoff.',
  stealth:'Press Decoy and watch for a reaction.',
  shooter:'Press Pulse and check where it lands.',
  quest:'Choose Explore in 3D and see how your view changes.',
  voxel:'Use Rotate view right and watch the island turn.',
  life:'Select Next hour and check the Daybook.'
};
// Let the lead decide which observation would answer the creator's
// question, without inventing a different goal or game system.
const openingRoles=['menu-and-hud-specialist','onboarding-designer','playability-specialist'];
export function openingLead(work){
  const review=work?.canvasSource?.revisionReview;
  const crew=work?.crew;
  const genre=review?.openingGenre;
  if(review?.playtest!=='opening'||!Object.hasOwn(firstInput,genre)||!Array.isArray(crew)||
    crew.length!==openingRoles.length||!crew.every((role,i)=>role===openingRoles[i]))return;
  const action=firstInput[genre].replace(/\.$/u,'');
  const options=[
    ['Find out whether a new player can choose Play without prompting.',
      'Ask what the player expects to happen when they choose Play.'],
    ['Check what the player predicts before this move — '+action+'.',
      'Observe the first sign that this action worked — '+action+'.'],
    ['Compare hesitation before the first move on each run.',
      'Watch whether a player can repeat the first move after returning to the title.']
  ];
  const directions=Object.fromEntries(crew.map((name,i)=>[name,options[i]]));
  return {directions,format:{type:'object',additionalProperties:false,required:crew,properties:
    Object.fromEntries(crew.map(id=>[id,{type:'string',enum:directions[id]}]))},
    validate(items){
      if(items.length!==crew.length||items.some(({id,assignment},i)=>id!==crew[i]||!options[i].includes(assignment)))
        throw Error('Choose one available first-move check for each specialist.');
    }};
}

// The worker receives the real input again at the point of handoff.
// A lead cannot replace a game control with its own imagined one.
export function firstDecision(genre,role){
  if(!Object.hasOwn(firstInput,genre))return null;
  const action=firstInput[genre];
  if(role==='menu-and-hud-specialist')return {
    sequence:['Look at the title.','Choose Play.'],
    focus:'Stay on the title screen. Only Play can start play. No level actions are visible yet. Ask how the player recognizes Play. Stop there.'
  };
  const decisions={
    'onboarding-designer':'The level has already started. Ask what the player predicts the level control does, then what actually happened.',
    'playability-specialist':'Compare hesitation when repeating the same level action across two separate runs.'
  };
  return {sequence:['Choose Play on the title. The title disappears. The level is now running.',action,
    'End the run via Menu.','Choose Play again on the title. Only now can the player repeat the action.',action],
    focus:decisions[role]??'Menu and HUD checks starting. Onboarding checks the game action. Playability checks repeating that action.'};
}
export const scanControls = 'Face mark turns toward the next location and levels the view. Walk until it says Match angle. Drag the view or press I to tilt up and K to tilt down. Follow the Up or Down hint until View matched appears, then choose Capture. Match angle lines up the camera automatically. The game is silent.';

// Give each department a separate decision. A chain of the same walkthrough
// three times leaves the person testing the game with no useful comparison.
export function playtestGuidance(kind, role, genre) {
  if (!kind) return '';
  if (kind === 'opening') {
    const focus=firstDecision(genre,role);
    return ' Use only the controls named in this first-decision exercise. '+openingControls+
      ' You have no picture or results. Never guess colors, button positions, scores or resources. '+
      (focus?'Test only these steps in this order. '+focus.sequence.join(' ')+' '+focus.focus:'')+
      (role?' Stay within this one decision. Write a short question and one observable check. Two sentences.':
        ' Keep starting the level and taking the first in-game action distinct. Include the actual game control by name.');
  }
  const controls = kind === 'scan' ? ' Use these actual controls for Find the shot. ' + scanControls +
    ' Face mark is a movement button. There is no face tracking. Never guess a tilt or add hardware, objects or sounds.' : '';
  const focus = role === 'playability-specialist' ? 'Give just one observable difference between the two attempts and what that difference would mean.'
    : role === 'controls-designer' ? 'Explain only the input to try and its immediate feedback. Include touch when available.'
    : role === 'blender-camera-and-shots-specialist' ? 'Explain only how to distinguish a camera location from the direction it needs to look.'
    : 'Offer a single decision from your own specialty. Explain why it matters in this case.';
  return ' Plan a hands-on comparison in the existing game. Use only the actions described in the saved exercise or by the creator. Ignore prior suggestions that contradict the controls. No additions, implementation, invented observations or guessed measurements.' +
    controls + (role ? ' Two short sentences, up to 45 words. No headings, lists or repeated walkthrough. ' + focus : '');
}

// Resolve only immutable links inside the project. A label, file name or
// current pitch cannot select recipients. Rules can come from a solo job.
export function gamePlaytest(db, projectId, revisionId, web) {
  if (web.cinematic) return cut;
  if (web.storyPaths) return story;
  const source = web.provenance?.source;
  if (source === 'title-game' && web.openingGame) {
    const title = db.prepare(`SELECT length(trim(t.design->>'$.help'))>0 AS help,l.genre
      FROM opening_title t JOIN revision r ON r.project_id=t.project_id
      JOIN level_take l ON l.id=t.design->>'$.target' AND l.project_id=t.project_id
      WHERE r.id=? AND t.project_id=? AND t.id=? AND t.proof=? AND t.design->>'$.kind'='game'`)
      .get(revisionId, projectId, web.openingGame.id, web.openingGame.proof);
    if (!title || !Object.hasOwn(firstInput,title.genre)) return;
    const second=title.help?'Read Controls before trying again.':'Try again without help.';
    return {openingGenre:title.genre,...exercise('Try the first decision', ['menu-and-hud-specialist','onboarding-designer'],
      'Choose Play. '+firstInput[title.genre]+' Open Menu above the level, then End run and return to title. '+second,
      'What did you try first? What was easier or harder on the second run?')};
  }
  if (typeof source === 'string' && Object.hasOwn(packages, source)) return packages[source];
  const link = db.prepare(`SELECT 'level' AS origin, t.genre AS topic FROM level_build b JOIN level_take t ON t.id=b.take
      WHERE b.revision_id=$revision AND t.project_id=$project
    UNION ALL SELECT 'rule', CASE WHEN w.definition->>'$.key'='solo' THEN w.definition->>'$.jobs[0][0]' ELSE w.definition->>'$.key' END
      FROM rule_game g JOIN crew_workflow w ON w.id=g.workflow WHERE g.revision=$revision AND w.project_id=$project
    UNION ALL SELECT 'encounter', NULL FROM encounter_build b JOIN encounter_take t ON t.id=b.take
      WHERE b.revision_id=$revision AND t.project_id=$project
    UNION ALL SELECT 'systems', NULL FROM system_build b JOIN system_version t ON t.id=b.version_id
      WHERE b.revision_id=$revision AND t.project_id=$project
    UNION ALL SELECT CASE WHEN g.revision_id IS NULL THEN 'landscape' ELSE 'rally' END, NULL
      FROM landscape_build b JOIN landscape_take t ON t.id=b.take LEFT JOIN landscape_race g ON g.revision_id=b.revision_id
      WHERE b.revision_id=$revision AND t.project_id=$project
    UNION ALL SELECT 'visit', NULL FROM character_visit WHERE revision_id=$revision AND project_id=$project
    UNION ALL SELECT 'planes', NULL FROM plane_game WHERE revision=$revision AND project_id=$project`)
    .get({ revision: revisionId, project: projectId });
  if (!link) return;
  if (link.origin === 'level') return Object.hasOwn(levels, link.topic) ? levels[link.topic] : undefined;
  if (link.origin === 'rule') {
    for (const [key, [title, partner, goal, check]] of Object.entries(rules)) {
      const role = genreRoles.get(key);
      if (link.topic === key || link.topic === role) return exercise(title, [role, partner], goal, check);
    }
    return;
  }
  return built[link.origin];
}
