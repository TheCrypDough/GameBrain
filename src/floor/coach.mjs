import {genreTeams} from '../workspace/genre-teams.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

// These checks use only controls present in the playable Rule Lab games.
// The broader design checks in genreTeams also cover potential future rules.
export const playChecks={
  puzzle:'Press a switch, choose Undo and press it again. Did the same lights change?',
  tactics:'Preview a move, choose Change plan, then try Wait. Is the cost clear before you commit?',
  squad:'Watch the crossing count. Recall a unit and check who leaves the queue.',
  survival:'Watch the supply count on each leg. If the item is offered, compare Buy item with Keep supplies using Undo.',
  runmap:'Find the key, try Reload and check your bag. What survives when you start the next run?',
  racing:'Miss a gate, then choose Return to track. Check the next gate and the clock.'
};

// These are starting questions, not observations about a private draft.
// Opening the project never sends the title, saved work or specialist brief.
const practice={
  ...Object.fromEntries(genreTeams.map(team=>['play_'+team.key,[team.role,'playability-specialist',
    playChecks[team.key],'Coach me through this check. Ask what I saw before suggesting a change. '+playChecks[team.key]]])),
  move_replay:['playability-specialist','debugging-specialist',
    'Replay up to the move, then step through what it changed.',
    'Help me distinguish a confusing cue from a game rule that behaved incorrectly. Ask me what I expected before the move.'],
  story_preview:['film-director','prose-writer',
    'Identify the first idea the words and the picture have in common.',
    'Help me translate an opening line into one camera move and a gesture. Ask me which words I want to reveal.'],
  staged_choice:['playable-film-assembly-specialist','narrative-systems-designer',
    'Skip to the first action, then watch the whole scene. Check both paths.',
    'Show me how to keep a clue readable on both sides of a skippable scene without giving away the outcome.'],
  screen_keepers:['film-director','editor',
    'Watch the whole gesture across two shots before changing either trim.',
    'Help me compare a full take and a motion test. Ask what the audience should notice and give me one thing to check at the cut.'],
  screen_board:['editor','supervising-sound-editor',
    'Play the sequence once for the action and again for sound.',
    'How can I tell whether a cut is a beat early or a beat late? Give me a listening check too.'],
  storyboard_version:['storyboard-artist','film-director',
    'Watch the sequence without dialogue. Where does the audience first understand what has changed?',
    'Teach me to choose a wide shot, a close-up and an insert for one action. Ask for my idea before proposing the shots.'],
  asset_register:['asset-librarian','continuity-editor',
    'What detail makes this item recognizable? Give each story change a variant and each correction a new version.',
    'Show me how to distinguish two states of a costume, location or prop while keeping one recognizable detail.'],
  shot_reference:['continuity-editor','asset-librarian',
    'Give each reference one job. Check whether the timing and camera leave room to see it.',
    'How should I check one shot’s reference order, motion cues and permissions before asking for a take?'],
  shot_take:['film-director','editor',
    'Watch one action. Which instant tells you what the performer wants? Mark that moment to check it again.',
    'Help me compare two takes at the same gesture, even if their timing differs. Include a listening pass.'],
  shot_match_note:['continuity-editor','film-director',
    'Follow the detail through the cutaway. Is the change a clue or an accident?',
    'Help me check a continuity change across a cutaway. How could staging or framing fix one detail before another generation?'],
  directing_rule:['film-director','creative-director',
    'Try the rule on a second scene. Name the moment where you would make an exception.',
    'Help me test a directing rule on two shots. Ask for the rule first and let me decide which exceptions to keep.'],
  story_outline:['storyline-specialist','narrative-systems-designer',
    'Change one motive. Which later clue or payoff would stop making sense?',
    'Show me how to test one changed motive against a later clue and payoff. Keep both outlines available for a decision.'],
  chapter_version:['prose-writer','narrative-continuity-specialist',
    'Read one paragraph from the viewpoint character’s seat. Which detail could they actually know?',
    'Help me check one paragraph for point of view and voice. Ask for a short passage first and keep any rewrite separate.'],
  writing_reference:['narrative-continuity-specialist','character-development-specialist',
    'Pick a detail that has changed. Check which scenes still rely on the old version.',
    'Give me a way to separate a character’s belief from a confirmed fact. Follow one example through a later scene.'],
  screenplay_revision:['screenwriter','film-director',
    'Cover the dialogue. Which gesture or sound would still tell us what changed?',
    'Help me translate an internal thought into a visible action and a sound. Ask which scene I want to use.'],
  beat_take:['narrative-systems-designer','playability-specialist',
    'Try the choice without watching the opening. Can you still tell what each action costs?',
    'Plan a short test of a playable scene with and without its opening. Help me spot a clue a player could miss.'],
  performance_scene:['film-director','editor',
    'Watch the cut without dialogue. Can you tell who just changed their mind?',
    'How could I show a change of mind with one camera move or a reaction shot? Give me two approaches to try.'],
  performance_rehearsal:['playable-film-assembly-specialist','playability-specialist',
    'Take control early. Do you still understand your options before you move?',
    'Help me choose a handoff frame. How can I make the choice clear to someone who skips the opening?'],
  unfinished_rehearsal:['playable-film-assembly-specialist','dialogue-specialist',
    'Finish the missing lines or separate the two actions. Then play each choice once.',
    'Help me finish a playable choice. Ask which lines are missing and suggest two actions with clearly different costs.'],
  conversation_rehearsal:['playable-film-assembly-specialist','npc-behavior-engineer',
    'Try the same path twice. What changes if you make a promise before leaving?',
    'Help me test a character encounter with and without a promise. Use the same exit and compare the next decision after Skip.'],
  figure_take:['movement-director','animator',
    'Hide the face and watch the silhouette. Does the pose still read?',
    'Walk me through checking weight and intention in a character pose before adding details.'],
  figure_shot:['blender-camera-and-shots-specialist','cinematics-editorial-lead',
    'Pause on the first and last frames. Where does your eye land?',
    'Help me check framing and screen direction across a camera move. Explain what I should look at on the first and last frames.'],
  actor_pair:['casting-director','dialogue-performance-director',
    'Listen to the exchange without looking. Can you tell who holds the upper hand?',
    'Suggest two contrasting readings of a short exchange. Ask which two roles are in the scene before proposing lines.'],
  frame_sheet:['animation-layout-artist','animator',
    'Compare the first and last poses. Check the distance the character travels between them.',
    'Give me a way to spot uneven spacing in a short movement and improve it without changing its length.'],
  cel_version:['cel-animator','animation-checker',
    'Play the loop at speed. Look for a jump between its last drawing and its first.',
    'Help me diagnose a jump at the loop point. Explain how to separate a timing problem from a drawing problem.'],
  plane_take:['animation-layout-artist','compositor',
    'Watch the edges of the nearest layer as the camera moves. Does the background stay covered?',
    'Help me plan a foreground, middle distance and background for a camera move without exposing empty edges.'],
  plane_game:['gameplay-designer','playability-specialist',
    'Play from the start without instructions. Is the first thing you can touch obvious?',
    'Suggest a way to show the first action through motion and framing, then a quick test with a new player.'],
  game_opening:['menu-and-hud-specialist','onboarding-designer',
    'Hand someone the start screen. What do they tap first, and what do they expect to happen?',
    'Give me a quick first-play test from the menu to the first move. Show me how to tell a hard-to-find button from a confusing control.'],
  film_opening:['motion-graphics-designer','editor',
    'Read the title aloud at a natural pace. Is there time to look at the first image?',
    'Help me time a film title against the first shot. Compare reading during the reveal with holding on the full title.'],
  opening_title:['motion-graphics-designer','ui-ux-designer',
    'Try the title at phone size. Which word do you read first?',
    'Show me how to test the title at small sizes. Compare a change in spacing with stronger contrast.'],
  title_movie:['motion-graphics-designer','film-delivery-specialist',
    'Play the reveal twice. Count only the frames where you can read the whole title.',
    'Help me balance the reveal and the time the finished title stays visible. Show me how to check the result at 24 frames per second.'],
  cover_trial:['audience-researcher','concept-artist',
    'Show each option for a second. Ask what people remember before asking what they like.',
    'Help me compare two covers fairly. How can I test both the subject and the words without nudging a viewer?'],
  cover_feedback:['concept-artist','audience-researcher',
    'Group the notes by what people missed. Which one change could fix more than one problem?',
    'Teach me how to separate first impressions from taste in cover feedback. Help me pick a small change and check it again.'],
  splat_walk:['geospatial-mapping-specialist','photoreal-integration-supervisor',
    'Look for gaps as the camera turns. Which surfaces still need another photograph?',
    'Help me check a 3D scan for holes and floating details. How can I tell an unseen surface from a camera problem?'],
  approved_pass:['blender-camera-and-shots-specialist','controls-designer',
    'Try walking the camera route yourself. Can a player turn the same corners?',
    'Help me compare a camera move with a playable route. Give me one test for eye height, clearance and turning at the tightest corner.'],
  level_take:['level-designer','gameplay-designer',
    'Start from the entrance. What landmark tells the player where to go next?',
    'Help me test the route from spawn to the first decision. Compare a landmark with a lighting cue.'],
  encounter_take:['encounter-designer','action-combat-designer',
    'Watch the first threat at normal speed. Can a new player read the warning in time?',
    'Help me balance the warning, response window and recovery of one encounter. Give me a simple first playtest.'],
  system_version:['mechanics-designer','progression-designer',
    'Spend the smallest possible amount. Can the player get stuck with no way to earn more?',
    'Give me a small test for a resource loop, including what happens after spending everything.'],
  harbor_world:['multiplayer-engineer','qa-playtest-lead',
    'Have a second player join midway. Check what they see and what survives a reconnect.',
    'Design a two-player reconnect test. Separate what the server owns from what each player sees.'],
  quest_party:['quest-writer','multiplayer-engineer',
    'Check the next objective from the point of view of a late arrival.',
    'Help me test how a late arrival learns what the party has done and what remains.'],
  landscape_take:['environment-artist','terrain-generation-specialist',
    'Compare the skyline from eye level and from above. Which landmarks survive the change of scale?',
    'Help me test a landscape for scale and navigation at walking height. Include one way to check steep slopes.'],
  location_scout:['geospatial-mapping-specialist','environment-artist',
    'Identify the first place where the photos stop giving reliable evidence.',
    'Help me separate measured geometry, visual references and imagined detail on a scouting route. Include missing interiors.'],
  content_cut:['editor','supervising-sound-editor',
    'Play through the cut with your eyes closed. Does the sound give away the next shot too early?',
    'Show me how to compare an early sound cue with a cut on the picture. Tell me what to listen for.'],
  recording_edit:['dialogue-editor','editor',
    'Listen across a removed phrase. Does the room sound or breathing suddenly change?',
    'Give me a short listening pass for edits in a spoken recording, including breaths, rhythm and room tone.'],
  motion_board:['trailer-and-shorts-producer','marketing-audience-lead',
    'Watch the first two seconds on mute. What would make someone stay?',
    'Help me plan two different opening shots for the same audience and a fair way to compare them.'],
  project_look:['look-development-artist','colorist',
    'Imagine the scene at dusk. What keeps the main character distinct from the background?',
    'Help me compare the same character in two lighting conditions while keeping their silhouette and colors recognizable.'],
  production_plan:['producer-coordinator','creative-director',
    'Pick one moment to prove across formats. Decide what the reader, viewer or player should feel.',
    'Help me choose one moment to try in my planned formats. Explain what each medium should do differently.'],
  crew_workflow:['project-lead','producer-coordinator',
    'Pick one handoff. What does the next person need before they can start?',
    'Help me define a handoff between two specialists. Specify what one delivers, what the other checks and what needs my decision.'],
  crew_lineup:['producer-coordinator','project-lead',
    'Check who makes the first pass and who reviews it.',
    'Help me choose the smallest useful team for one creative task and decide who should review the work.'],
  workflow_output:['creative-director','producer-coordinator',
    'Pick one recommendation. What would you need to see or hear before using it?',
    'Help me turn a proposal into a small comparison. Keep the result separate from an approval.']
};

export function projectCoach(desk){
  const entry=practice[desk];
  if(!entry)return;
  const [first,second,hint,question]=entry;
  return {hint,question,people:[first,second].map(findSpecialist)};
}

export function coachForm(path,plan,e){
  const {people,question}=plan;
  return `<details class="pj-coach" data-pj-coach>
    <summary>Work with the ${e(people[0].name)}</summary>
    <form method="post" action="${path}/workspace" target="_blank" rel="noopener">
      <label>Ask a specialist<select name="recipient">${people.map(person=>
        `<option value="@${person.id}">${e(person.name)}</option>`).join('')}</select></label>
      <label>What would help?<textarea name="question" rows="3" dir="auto" maxlength="420" required>${e(question)}</textarea></label>
      <p>Only this question goes into the draft. Add any details you want to share. Review it before anyone starts.</p>
      <div class="pj-row">
        <button class="action" name="purpose" value="teach">Teach me ↗</button>
        <button class="quiet" name="purpose" value="work">Plan the work ↗</button>
        <button class="quiet" name="consult" value="heads">Meet the leads ↗</button>
      </div>
    </form>
  </details>`;
}
