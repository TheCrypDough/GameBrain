// Local observation sheets shared by the Studio and the private text adviser.
// A row is a named measurement and one way to investigate a difference.
// Use one unit per sheet. A tag stands for a state, never a real log or path.
const comparisons=new Map();
function record(roleId,title,columns,setup,rows,tag=false) {
  comparisons.set(roleId,{title,columns,setup,rows,tag});
}

record('unity-specialist', 'Separate objects from subscriptions', ['First entry', 'Return'],
  'Use one action on the same scene at the same point. Record the Unity version, domain and scene reload choices and every object’s identity before changing code.', [
    ['Active input owners', 'Count persistent objects beside the new instances. Follow creation, activation and disposal through the scene change.',
      'How many active owners receive the same physical press on each visit?'],
    ['Live subscriptions', 'Follow static state and match each registration to a removal on the same owner. Compare play mode and a fresh build separately.',
      'Does every new registration for that object have a matching removal?'],
    ['Action calls', 'Log the input event and handler identity on each invocation. Check for a second input map or code path if owner and subscription counts agree.',
      'Does one fresh press reach the action once or more than once?']
  ]);

record('unreal-specialist', 'Find where a camera stays attached', ['Editor play', 'Private build'],
  'Use the same Unreal revision, map, player and sequence in editor play and a private cooked build. Mark the last cut and the next input. Use short matching labels for identities.', [
    ['Last bound camera', 'Compare the actor binding, sequence asset and cooked map at the first cut that differs.',
      'Which camera owns the last cut in each build?'],
    ['Sequence end reached', 'Trace natural completion, interruption and cleanup separately. Check what the last section should restore.',
      'Do both runs reach the same end of the sequence?'],
    ['View target after input', 'Compare the controller, possessed pawn and actual view target after the last cut. Track who sets the view next.',
      'Who owns the view when the next player input arrives?']
  ], true);

record('godot-specialist', 'Trace one signal through a reload', ['First visit', 'After reload'],
  'Use one fresh input on each visit to a small copy. Note the Godot build, node paths and instance IDs at tree entry and exit. Include persistent autoloads. Count before editing connections.', [
    ['Signal emissions', 'Follow the input back to each emitting instance. Check whether the old and new nodes both survive the transition.',
      'Does one fresh input produce the same number of emissions on both visits?'],
    ['Receiver calls', 'For each emission, compare the connected callables with the instances that actually ran. Check for an old receiver that never left.',
      'Which node instances receive the same emission before and after re-entry?'],
    ['State changes', 'Trace each write back to a callback. If one call changes the state twice, look for a second writer before changing the signal.',
      'Which state writes can you trace back to a single callback?']
  ]);

record('three-js-specialist', 'Separate a second loop from retained resources', ['Warm start', 'After return'],
  'Use the same settled scene and renderer after warming up. Repeat the round trip. Assign each displayed frame an ID and count callbacks and draws in one matching frame. Compare one resource class at a time.', [
    ['Active animation callbacks', 'Record each loop owner and its start and stop. Check for two callbacks on one display frame.',
      'How many animation callbacks share the same display timestamp after returning?'],
    ['Render calls', 'Identify each pass and renderer. An intentional second pass and a second loop need different tests.',
      'Which renderer issues each draw for the same camera and scene?'],
    ['Live textures or geometries', 'Check the settled inventory over several trips. Follow ownership, shared references and disposal before calling growth a leak.',
      'Which resources remain after each return to the same settled scene?']
  ]);

record('bevy-specialist', 'Compare when an entity becomes visible', ['Expected tick', 'Observed tick'],
  'Use one spawn and a common tick zero. Record the same entity and camera, schedule, system sets and run conditions. Count elapsed update ticks to each landmark.', [
    ['Spawn requested', 'Check when the producing system ran and whether a run condition delayed the request.',
      'On which tick is the entity first requested?'],
    ['First matching query', 'Compare deferred command application with the first consumer query. Check ordering and component filters before adding a barrier.',
      'When can the consumer first see the entity and all required components?'],
    ['Camera follows', 'Trace transform propagation and camera update order before comparing the rendered frame.',
      'Does the follow camera use the new transform on that same tick?']
  ]);

record('brutal-specialist', 'Follow a frame through BRUTAL', ['Reference run', 'Problem run'],
  'Confirm the actual C# entry point, target framework and graphics backend. Use a small changing primitive on a copy. Compare equal observation windows after startup.', [
    ['Updates with changed state', 'Follow initialization and input into the first change. Check whether the update loop is still advancing.',
      'Does a changing value reach the update stage?'],
    ['Draws submitted', 'Follow that change to the draw submission. Inspect the target, viewport and draw order relative to the clear.',
      'Which submitted draw contains the changed value after the clear?'],
    ['Frames presented', 'Check whether the target receives the draw before presentation. Trace a visible frame marker through to the window.',
      'Does the presented image contain the same frame marker as the draw?']
  ]);

record('phaser-specialist', 'Find listeners that survive a restart', ['First start', 'After restart'],
  'On one fresh key press per visit, trace scene start, shutdown and restart. Log handler identity, registration and removal. Count keyboard or sound handlers separately.', [
    ['Scene listeners', 'Match each listener to its scene lifetime. Check whether the old scene still receives the event.',
      'Which handlers belong to the new scene after restart?'],
    ['Global listeners', 'Compare the long-lived keyboard or sound owner before and after shutdown. Look for new registrations made on every scene start.',
      'Do any listeners attached outside the scene remain after shutdown?'],
    ['Calls for one press', 'Follow a single event through callbacks to one effect. Separate repeat input, duplicate callbacks and two effects inside one handler.',
      'Which callbacks run for a single fresh key press?']
  ]);

record('gamemaker-specialist', 'Follow a held key across rooms', ['Tap and release', 'Hold through entry'],
  'Use the same confirm key and the same destination. Record room, step, instance and persistent owners. Compare a release before transition against holding through it. Count at the destination before any second press.', [
    ['Fresh press edges', 'Trace press, held state and release across the last old step and the first new step. Distinguish a held key from a new press.',
      'Is there a new press edge after the room changes?'],
    ['Owners consuming input', 'Check persistent controllers beside new room instances. Identify the instance handling each edge or held state.',
      'Which instances consume the same action on each side of the transition?'],
    ['Actions triggered', 'Trace which event commits each action. Check for a held-state condition or an additional collision before adding a delay.',
      'Does the next action still occur if you release the key before the transition?']
  ]);

record('construct-specialist', 'Follow a selection through an event sheet', ['Intended', 'Observed'],
  'On a copy, give three instances different labels. Touch just one. Trace the picked object type and IDs at each condition, subevent, loop and action. Keep an untouched instance as a control.', [
    ['Instances in contact', 'Compare the actual overlap pair with the trigger owner. Check for overlapping collision shapes or a repeated trigger.',
      'Which instance is actually touching the player at the trigger?'],
    ['Instances picked at action', 'Mark where the picked list changes or widens. Check the object type, family, loop and nested event scope.',
      'Which instance IDs survive the last condition and reach the action?'],
    ['Instances changed', 'Log the target ID and change inside the action. Check a global variable or a later event if selection is correct.',
      'Do the changed instances match the ones selected for the action?']
  ]);

record('defold-specialist', 'Follow focus through a collection change', ['Fresh scene', 'After transition'],
  'Use the same input on a clean load and after leaving the menu. Trace sender, receiver and actual collection load, initialization, enable and unload messages in order.', [
    ['Enabled collection', 'Check which collection is ready at the first press and whether the outgoing menu is still enabled.',
      'Which collection is active when the first press arrives?'],
    ['First focus owner', 'Compare acquisition and release in message order. Look for an outgoing component that still holds input focus.',
      'Which components hold input focus immediately after the transition?'],
    ['Component using the press', 'Follow the press through the input stack. Separate consuming a press from forwarding it to another component.',
      'Where does the press stop travelling through the input stack?']
  ], true);

record('gdevelop-specialist', 'Separate entry from continuous contact', ['Expected', 'Observed'],
  'Use one player and two adjacent triggers. Track a separate inside flag for each player and trigger pair. Enter A, hold, touch B while still on A, leave A and re-enter A. Keep B active. Count just A’s effects.', [
    ['On first entry', 'Check which instance moved from outside to inside. Only that pair can earn its effect.',
      'Which pair first changes from outside to inside?'],
    ['While still inside', 'A held overlap should add nothing. Check whether entering B changes A’s flag or a frame event repeats the effect.',
      'Does entering B affect A while the player is still inside A?'],
    ['On genuine re-entry', 'Clear A’s marker only on its own exit. Verify exactly one new effect on returning to A and no new effect for B.',
      'After leaving A, does a fresh entry fire exactly once while B remains active?']
  ]);

record('playcanvas-specialist', 'Follow an asset from request to surface', ['Editor preview', 'Private build'],
  'Use one entity and the same revision. Compare editor preview against a clean, private load of the published build. Use matching labels for the same resource. Leave URLs and tokens out.', [
    ['Requested asset', 'Compare entity activation, asset variants and the exported manifest for the same revision.',
      'Are the preview and the published scene asking for the same asset?'],
    ['Loaded resource', 'Compare the response, resource readiness and failures with a clean cache before editing the material.',
      'Which resource is ready when the mesh first appears?'],
    ['Bound material', 'Trace assignment to the actual mesh instance at first display and after reactivation. Check late overrides.',
      'Does the intended mesh still use the expected material after activation?']
  ], true);

record('babylon-js-specialist', 'Compare camera input after a reload', ['Fresh scene', 'After reload'],
  'Repeat one measured gesture at the same sensitivity and viewport. Keep a record of the active camera, the canvas and the scene before and after reload.', [
    ['Attached input handlers', 'Check which camera attached to the canvas and which previous camera detached. Track the owner of each input handler.',
      'Which camera is attached to the active canvas?'],
    ['Observer callbacks', 'Look for retained observers on a long-lived input source after the old scene is disposed.',
      'How many observers handle the same input before and after reloading?'],
    ['Render calls per display frame', 'Trace each live render loop to its owner. Compare camera position changes at equal elapsed time before adjusting sensitivity.',
      'Does each display frame invoke the same number of renders after the reload?']
  ]);

record('roblox-studio-specialist', 'Trace who receives a collectible', ['Intended', 'Observed'],
  'Use a private server with test clients A and B. Give them different starting scores. Let only A claim one shared collectible. Record both balances on the server and each client’s display separately. Compare changes from the starting scores.', [
    ['Server grants to A', 'Check the claimant and collectible identity at the server. Replay the same request and look for an extra grant.',
      'How many grants does the server record for the claimant on the same pickup?'],
    ['Server grants to B', 'Check whether the server writes a shared score or iterates over players beyond the eligible recipient.',
      'Does the other player’s server balance change at the claim?'],
    ['B’s displayed awards', 'If B’s server balance is unchanged, trace the display binding and event recipient on both clients.',
      'Do both displays agree with their own server balances?']
  ]);

record('ren-py-specialist', 'Find a memory across rollback', ['Clean branch', 'After rollback'],
  'Choose the same alternative from a clean save and after undoing another choice. Compare at the same story point. Work on a disposable profile and leave the real saves and persistent data alone.', [
    ['Branch reached', 'Trace which label and choice history actually ran. Check whether rollback reached the point before the change.',
      'Does the new branch reach the same point as a clean playthrough?'],
    ['Story variable', 'Locate the write for this playthrough. Check its scope and whether the variable is restored at the checkpoint.',
      'Which variable drives the response and what value survives rollback?'],
    ['Remembered response', 'Trace the condition behind the line. Compare persistent data separately from state meant to follow the current branch.',
      'Does the line depend on persistent memory or the current playthrough?']
  ], true);

record('cocos-creator-specialist', 'Trace a node across reuse', ['First activation', 'After reuse'],
  'Mark one pooled node by ID and each reuse by a new generation. Record the parent’s activation, enable and disable order. Replay one identical action.', [
    ['Live listeners', 'Match listener removal to the same target and callback as registration. Look for callbacks owned by a prior generation.',
      'How many handlers are still bound when this node is enabled again?'],
    ['Animation events', 'Track the clip, playback and event source. Check for overlapping playback alongside the reused controller.',
      'Which clip and playback generation produce each event?'],
    ['Effects applied', 'Log the generation and action identity on each effect. Check for a pending callback after the node returned to the pool.',
      'Can any effect be traced to an earlier use of this node?']
  ]);

record('monogame-specialist', 'Separate update work from drawing', ['Steady frames', 'Slow frame'],
  'Use equal elapsed windows and the same input trace. Mark draw boundaries and the active time-step mode. Record consumed time and movement on each update between draws.', [
    ['Simulation updates', 'Compare how many updates fall between draws. Check total simulated time and displacement over the full window before blaming catch-up.',
      'How much simulation time do all the updates between draws consume?'],
    ['New press edges consumed', 'Follow one input edge across all catch-up updates. Check whether a single press is consumed more than once.',
      'How many times is one new press consumed during catch-up?'],
    ['Draws', 'Compare the position at each draw with the last completed update. A slower draw rate can hide otherwise correct movement.',
      'Does each draw show the last completed update?']
  ]);

record('uefn-specialist', 'Follow an award across rounds', ['Round one', 'Round two'],
  'Use a private test with synthetic player labels. Keep the target and action fixed. Log one device event in each round, including its round, sender and recipient. Keep the wiring intact while measuring.', [
    ['Active subscriptions', 'Pair each subscription with its owner and lifetime. Check whether a device or Verse listener survives the round boundary.',
      'Which subscriptions survive the round boundary for the same device?'],
    ['Callback invocations', 'Trace callbacks per emitted event. Check for two senders or for the same event reaching multiple listeners.',
      'How many callbacks follow one device event in each round?'],
    ['Awards recorded', 'Follow each callback to its recipient and committed award. Check for an additional award path before changing the devices.',
      'Does each recorded award trace back to a distinct intended action?']
  ]);

record('o3de-specialist', 'Check where a prefab points', ['Intended copy', 'Observed copy'],
  'On a throwaway level, give the original and copy distinct labels. Check whether the target should be local to the copy or shared. Compare resolved entity references during one activation.', [
    ['Prefab owner', 'Compare the instance hierarchy with its source template. Trace nested instances before editing the source.',
      'Is the component on the expected prefab instance?'],
    ['Resolved target', 'Inspect instance overrides and remapping on the component. Distinguish a local child from a deliberately shared reference.',
      'Does the copy resolve the reference to its own child or a shared target?'],
    ['Entity receiving the action', 'Follow the activation through the addressed event. Look for a cached target or listener still attached to the original.',
      'Which entity receives the event when only the copy is activated?']
  ], true);

record('web-game-specialist', 'Follow the first touch after resuming', ['Fresh tab', 'Resumed tab'],
  'On the affected phone, repeat the same gesture in a fresh tab and after leaving and returning. Record visibility, focus, cancellation, pointer identity and the current canvas bounds.', [
    ['New presses received', 'Check that the page is visible and focused. Trace cancellation, capture and pending touches from before suspension.',
      'Does a new touch arrive at the visible canvas after the tab returns?'],
    ['Input callbacks', 'Compare listener owners before and after resuming. Check both a missed reattachment and a second binding.',
      'Which listener owns the first new touch after resuming?'],
    ['Actions accepted', 'Check current bounds, coordinate mapping and the resumed simulation. Look for a stale pointer or an input gate left closed.',
      'Do the current bounds map that touch to the expected control?']
  ]);

record('rpg-maker-specialist', 'Check an event after saving', ['Before leaving', 'After return'],
  'On a disposable map, record the edition and event identity. Trigger the event once. Compare a map return, then separately a save and cold reload. Do this before changing pages or adding a plugin.', [
    ['Event flag', 'Check the exact map, event and self switch or variable before saving and after loading. Identify when the value first changes.',
      'What value does the same event flag have before leaving and after loading?'],
    ['Active page', 'Compare page conditions and priority against that flag. Look for a different eligible page.',
      'Which page is active at the first moment the state looks wrong?'],
    ['Visible state', 'Check the selected graphic and any later commands. Verify that a closed-looking event cannot grant its reward twice.',
      'Does the visible state agree with the active page and the actual reward count?']
  ], true);

record('custom-engine-specialist', 'Check a proposed first launch', ['Build notes', 'Disposable copy'],
  'Identify the revision and read the supplied build notes or README. Use short labels for the expected values and what the copy actually contains. Leave unverified entries blank. Stop if there is no documented entry point.', [
    ['Source revision', 'Match the source revision to the build notes before acting on them. Ask the maintainer which revision to use if they disagree.',
      'Which source revision, if any, do the build notes describe?'],
    ['Runtime or toolchain', 'Confirm the named runtime, dependencies and target. Keep unverified installers and scripts unopened.',
      'Which runtime and target can the maintainer confirm for this revision?'],
    ['Documented entry point', 'Request the exact entry point and expected artifact. Only plan a reversible smoke test on a copy after both are known.',
      'What entry point and expected output can the maintainer verify before a test?']
  ], true);

record('blender-build-specialist', 'Check a duplicate’s pivot', ['Intended copy', 'Observed copy'],
  'On a copy, identify the moving part and mark the desired pivot and local axes. Label the original and duplicate differently. Try a small rotation, then reverse it.', [
    ['Origin and axis', 'Inspect the origin and local orientation against the hinge. Compare transforms before moving geometry or applying anything.',
      'Does the duplicate rotate around its own pivot and local axes?'],
    ['Parent or control', 'Trace the parent chain, shared data, constraints, drivers and modifier targets back to their owners.',
      'Do the duplicate’s controls still reference any part of the original?'],
    ['Object that moves', 'Move the duplicate alone, then the original. Check for an unintended linked control and verify both return to the closed pose.',
      'What moves when only the duplicate rotates and returns to its starting pose?']
  ], true);

record('blender-camera-and-shots-specialist', 'Check a reveal at three frames', ['Intended view', 'Proxy view'],
  'Block the subject, foreground edge and required details with simple shapes. Lock the lens, timing and subjects. Translate the camera sideways for parallax. Label each view hidden, partial or clear.', [
    ['Opening frame', 'Check the entire silhouette and every required detail from the render camera. Close any gap at the foreground edge.',
      'Is every detail meant to be hidden fully blocked in the first frame?'],
    ['Midpoint', 'Trace the screen edge across the subject. Move the camera position to change occlusion. Panning in place cannot reveal what is behind an opaque edge.',
      'At what point in the move does the subject first clear the foreground edge?'],
    ['Last frame', 'Verify every requested detail clears the foreground and the crop. Scrub between all three frames for clipping and unintended early reveals.',
      'Which required details are completely visible inside the final crop?']
  ], true);

record('animator', 'See where a lift loses weight', ['Intended contact', 'Blocked pose'],
  'Track both planted feet and the load in world space. Compare the intended contact with the blocked pose at three moments. Use labels like planted, sliding or airborne. Step through the holds, then play at speed before adding secondary motion.', [
    ['Preparation · brace and grip', 'Mark each planted foot and the hand contact before the lift. Lower the hips into the brace while the object still rests on its support.',
      'Can you see the effort begin before the load leaves its support?'],
    ['Weight transfer · break contact', 'Find the instant the load leaves its support. Follow its weight through the grip, torso and hips to the planted foot. Track sliding across adjacent frames.',
      'Which contact moves first, and does the foot stay planted until its weight comes off?'],
    ['Settled hold · regain balance', 'Track the load as it slows and the body absorbs it. Check each supposed plant through the hold and keep the grip attached.',
      'Where does the combined weight settle relative to the support underfoot?']
  ], true);

record('asset-import-and-performance-specialist', 'Measure the cost of an import', ['Original import', 'One setting changed'],
  'File size alone cannot tell you runtime cost. On a copy, change one import setting. Keep the same asset revision, build settings, device, camera and scene. Measure at the same point after a cold load. Repeat on warm return and after unload. Compare appearance and request the target budget.', [
    ['Resident texture bytes', 'Read resident texture memory on the device. Record decoded format, dimensions, masks and mip levels separately from the compressed file.',
      'Which mip levels and texture copies are resident in each run?'],
    ['Resident geometry bytes', 'Inspect imported mesh buffers. Record visible parts, triangle counts, split vertices and extra mesh copies. Check collision memory separately.',
      'Does the import duplicate geometry or keep additional detail levels in memory?'],
    ['Submitted draw calls', 'Compare the same frame and passes. Count material slots and visible parts separately. Inspect batching and shadow passes before attributing a draw to a part.',
      'Which parts, material splits or passes account for any extra draws?']
  ]);

export function traceSheet(roleId) {
  const table=comparisons.get(roleId);
  if (!table) return;
  const {title,columns,setup,rows,tag}=table;
  const how=tag?'Use short labels like A and B. Repeat a label for the same state. Case matters. Keep real names and paths out.':
    'Use whole counts. Enter 0 only when you observed none.';
  const fields=rows.flatMap(([name],i)=>columns.map((col,j)=>['r'+i+'c'+j,name+' · '+col,tag?'A':'1']));
  return {title,help:setup+' '+how+' Leave unknowns blank.',fields,trace:table};
}

function cell(raw,tag) {
  const s=(raw??'').trim();
  if (!s) return;
  if (tag) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]{0,19}$/u.test(s))
      throw new RangeError('Use short labels of up to 20 letters or digits. Hyphens and underscores can follow the first character.');
    return s.normalize('NFC');
  }
  if (!/^\d{1,12}$/u.test(s)) throw new RangeError('Use a whole count from 0 through 999999999999. Leave an unknown count blank.');
  return String(Number(s));
}

export function compareTrace({columns,rows,tag},data) {
  const points=rows.map(([name,probe],i)=>{
    const a=cell(data['r'+i+'c0'],tag),b=cell(data['r'+i+'c1'],tag);
    return {name,probe,a,b,incomplete:a===undefined||b===undefined};
  });
  if (points.every(p=>p.incomplete))
    throw new RangeError('Complete both columns of at least one row. Leave unobserved values blank.');
  const missing=points.filter(p=>p.incomplete);
  const differences=points.filter(p=>!p.incomplete && p.a!==p.b);
  const basis=columns.join(' → ')+'\n'+points.map(p=>p.name+' · '+(p.a??'unknown')+' → '+(p.b??'unknown')).join('\n');
  const wait=missing.length?' Still unknown · '+missing.map(p=>p.name).join(', ')+'.':'';
  if (!differences.length) return {
    headline:missing.length?'The complete rows agree.':'All three observations match.',
    basis,note:missing.length?'Check the missing observations before drawing a conclusion.'+wait:
      'Matching entries can hide differences in order or ownership. Repeat the test and compare the underlying events.'
  };
  const first=differences[0];
  return {headline:'Check '+first.name.toLowerCase()+' · '+first.a+' → '+first.b,
    basis,note:first.probe+' This comparison alone cannot establish a cause.'+wait};
}
