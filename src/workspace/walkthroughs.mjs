// Shared, public instructions. Never put a project id, a saved name or a
// creator's draft in the catalog or the question offered to a specialist.
const step=(route,name,tryIt,target,role,question,options={})=>
  ({route,name,tryIt,target,role,question,...options});
const stage='[data-film-stage]';
const short='film-stage';
const level='levels';
const script='manuscript';
const title='titles';

export const walkthroughs={
  game:{name:'Make a game',steps:[
    step(level,'Make the first move',
      'Choose a game type. Play for ten seconds without reading the rules. What did you try first? Change one cue near the start and try again.',
      '[data-lv-start], [data-lv-screen], [data-q-map-view], [data-life-hour], [data-vx]',
      'gameplay-designer','How can I teach one move through the level itself? Give me a test I can run before and after a change.'),
    step(level,'Keep a playable version',
      'Give the level a name and save it. Try the offline game. Check the start and one restart before you move on.',
      '[data-lv-html], [data-lv-save], [data-lv-fork]',
      'playability-specialist','What should I look for on a first run and a restart? Suggest a quick check using only the first ten seconds.'),
    step(title,'Invite the player in',
      'Use Design a start screen on the saved level. Check the selected level in Opening. Add a title and one line of help, then save. Try the start button in the offline game.',
      '[data-ot-form] [name=title], [data-ot-save]',
      'menu-and-hud-specialist','How can I help a new player find Play without distracting from the title? Give me a phone-size check.',
      {link:'[data-lv-deliver] a[href*="/titles?level="], .pj-action a[href*="/titles?level="]'}),
    step('canvas','Watch a fresh start',
      'Use Save game to Canvas on a saved opening or Build for review on a saved level. If available, open that revision here. Let someone try one move without hints. Where did they pause?',
      'iframe.web-player, [data-crew-review] summary',
      'onboarding-designer','Plan a first-play observation. How can I tell a confusing menu from a confusing first move without coaching the player?',
      {link:'[data-ot-game] a[href*="/canvas?revision="], [data-lv-canvas][href*="/canvas?revision="]'})
  ]},
  film:{name:'Direct a short film',steps:[
    step(short,'Give the shot a subject',
      'Play the scene. Pick the person to follow. Try a second performer in Cast and decide who should get the last look.',
      '[data-fs-play]','film-director','Show me how to stage a short silent exchange so the last look changes its meaning.',{on:stage}),
    step(short,'Choose when to cut',
      'Pause just before a reaction. Cut here and follow the other performer in the next shot. Use Check a cut to compare the timing. Keep the version you prefer.',
      '[data-fs-split], [data-fs-time]','cinematographer','Teach me how to compare cutting before and after a reaction. What should the audience notice?',{on:stage}),
    step(short,'Make the movie',
      'Save the scene. Reopen the saved version to render the MP4 on a configured host. Watch the first and last frame. Start rough cut keeps the shots editable.',
      '[data-fs-render], [data-fs-edit][href], [data-fs-save]','editor','Give me a short review pass for a two-shot scene. What can I check before adding any sound?',{on:stage}),
    step('content','Listen across the cut',
      'Open your rough cut. Listen once without watching. Check the picture again and adjust one cut. Keep the original so you can compare both versions.',
      '[data-jt-choose], video, #project-cuts',
      'supervising-sound-editor','How can I check whether sound leads the picture too early? Describe a simple listening test.',
      {link:'a[data-fs-edit][href]'})
  ]},
  playable:{name:'Make a playable movie',steps:[
    step(short,'Stop before the decision',
      'Play the scene. Pause when the stakes are clear but neither actor has moved. Try a choice lets you rehearse two possible actions.',
      '[data-fs-choice], [data-fs-play]',
      'playable-film-assembly-specialist','How do I find the last frame before an audience decision becomes a character decision?',{on:stage}),
    step(short,'Give control to the player',
      'Save the scene and choose Make it playable. Pick the actor, write one question and give the two actions different consequences.',
      '[data-fs-inside], [data-fs-save], [data-edit=question]',
      'gameplay-designer','Help me give two actions different visible costs while keeping the same starting frame.',
      {on:stage+', [data-ip-editor]',link:'a[data-fs-inside]'}),
    step(short,'Play it both ways',
      'Watch the opening and choose a response. Restart, take control immediately and try the same response. Can you still explain the outcome? Try the other response too.',
      '[data-ip-skip], [data-ip-restart], [data-fs-inside], [data-fs-save]',
      'playability-specialist','Give me a test for watching, skipping, replaying and taking the other path. What should stay the same?',
      {on:'[data-ip-editor]',link:'a[data-fs-inside]'}),
    step(short,'Keep the playable cut',
      'Save the rehearsal. Try the private build and check both endings before you decide who can see it.',
      '[data-ip-save-draft], [data-ip-save], [data-ip-package], [data-fs-inside], [data-fs-save]',
      'qa-playtest-lead','Show me how to check one playable movie on a phone and a keyboard. Include the handoff from movie to player.',
      {on:'[data-ip-editor]',link:'a[data-fs-inside]'})
  ]},
  animation:{name:'Animate a drawing',steps:[
    step('cels','Draw two poses',
      'Draw a simple shape. Copy the pose, then move or redraw it. Compare the two positions before filling in the movement.',
      '[data-cel="pad"]','cel-animator','How do I choose two readable poses before I draw the frames in between?'),
    step('cels','Change the weight',
      'Hold the first pose longer. Compare a quick release with a slow one. Play the loop and save the action you want to keep.',
      '[data-cel="hold"], [data-cel="save"]','animator','Show me how to make a movement feel heavier by changing timing alone.'),
    step('multiplane','Add depth',
      'Add your saved action as a layer. Move the camera sideways. Compare how far the foreground travels against the backdrop.',
      '[data-pl="add-from"], [data-pl="stack"]','animation-layout-artist','Teach me how to separate foreground and background motion without losing the subject.')
  ]},
  book:{name:'Write and adapt a chapter',steps:[
    step(script,'Write a decision',
      'Start a chapter. Give someone two things they want and make them choose. Write the first consequence in their voice. Keep a private draft.',
      '[name=body], [data-compose], [data-manuscript] a[href$="/new"]','prose-writer','Give me a short exercise for revealing motivation through a decision. Leave the choice and prose to me.'),
    step('manuscript/continuity','Protect the character’s voice',
      'Write one limit on what this character knows or would say. Compare it with the later clue. Keep alternatives separate until you decide.',
      '[data-ct-edit] textarea, [data-ct-save], [data-ct-edit]',
      'character-development-specialist','Show me how to check a changed motivation against dialogue, point of view and the next clue without declaring a new story fact.'),
    step('manuscript/screenplays','Make the decision visible',
      'Draft a scene from the chapter. Replace an explanation with a visible action or a sound. Read the dialogue aloud and compare it with the original voice.',
      '[data-sc-heading], [data-es-source], [data-edition-script] nav',
      'film-director','How do I turn an internal decision into a shot? Help me keep point of view and distinguish a proposal from the author’s choice.')
  ]},
  place:{name:'Walk through a scan',steps:[
    step('splats','Check the scale',
      'Use The Orrery to learn the controls or a scan you have permission to use. Compare a known distance with the camera height. Look for gaps when you turn.',
      '[data-splats] [data-play], [data-splats] [data-align]',
      'geospatial-mapping-specialist','How do I check scale and coverage in a scan? Separate measured surfaces from imagined interiors.'),
    step('splats','Test a doorway',
      'Pause on a frame and choose Walk from here. Try a corner or a doorway. Return to the frame and use walls to stop movement through solid surfaces.',
      '[data-splats] [data-explore], [data-splats] [data-walls]',
      'controls-designer','How should I test turning, collision and eye height in a narrow doorway?'),
    step('splats','Compare a shot with a route',
      'Save a pass. Watch the whole route before deciding whether to hold or approve the picture. On an approved route, try Find the shot with a clue for each mark.',
      '[data-splats] [data-trail], [data-splats] [data-save], [data-splats] [data-note]',
      'blender-camera-and-shots-specialist','Give me one test to compare a camera path against a walking route. What counts as a camera issue rather than a gap in the scan?')
  ]},
  launch:{name:'Make a launch clip',steps:[
    step('content/launch-clips','Show the promise',
      'Start with a question your audience cares about. In the next shot show one detail they can verify. Finish with one invitation. Watch it muted.',
      '[data-mg-go="1"], [data-launch-clip]',
      'trailer-and-shorts-producer','Help me test the first two seconds without sound. What should be clear before the invitation?'),
    step('content/launch-clips','Check the phone cut',
      'Try a vertical version and hold the key detail long enough to read it. Compare the final beat with sound on and off. Keep a private version.',
      '[data-mg-go="2"], [data-mg-sound]',
      'motion-graphics-designer','Show me how to test the reading time and safe area of a vertical launch clip.'),
    step('content/covers','Choose a cover',
      'Use pinned pictures for two variations. Change only the image or the words. Shuffle them and ask which promise comes across first.',
      '[data-ct-image], .ct-empty, [data-ct-again]',
      'audience-researcher','Give me a first-glance cover test that avoids leading the viewer.'),
    step('marketing','Plan a small release',
      'Choose one audience, one channel and one response you want. Review the message and destination before sharing. Finishing this walkthrough keeps publication in your hands.',
      'a[href$="/marketing/launch"], a[href$="/marketing/announcement"]',
      'marketing-audience-lead','Help me plan a small launch test. What would make me change the message before reaching more people?')
  ]}
};
