// Each engine has its own question and failure condition. The version
// actually used by the project must be established before giving exact APIs.
const engineWork={
  unreal:['Map or sequence','Describe a map, Actor or Sequence and how the chosen Blueprint or C++ boundary should carry the behavior.',
    'Compare level load, player possession or sequence completion in the editor and a packaged build.'],
  unity:['Scene and prefab','Map the behavior to a scene, prefab, component ownership and an explicit input or timeline connection.',
    'Check initialization and references after a scene reload and in a player build.'],
  godot:['Scene and signals','Design a small scene tree with an owning node, reusable resources and the signal that connects the action.',
    'Compare scene entry, pause and reconnection of signals in an exported project.'],
  'three-js':['Render loop','Describe a scene, camera and updating objects. Separate simulation time, input and drawing.',
    'Check aspect ratio, resource disposal and renderer recovery after leaving the scene.'],
  bevy:['System schedule','Describe the entities, components, resources and schedule ordering for a single interaction.',
    'Check a state transition for stale entities or events arriving in the wrong update.'],
  brutal:['Playable sample','Identify a minimal project entry point and a window, input or scene lifecycle to verify against the checked-out sample.',
    'Choose an observable startup or shutdown signal and confirm which runtime and sample produced it.'],
  phaser:['Scene lifecycle','Specify preload, creation, input and update responsibilities for a small scene.',
    'Check that restarting the scene removes old input handlers, timers and duplicated actors.'],
  gamemaker:['Room and object events','Map the action to a room, object, event ordering and instance state.',
    'Compare a room restart with a return visit and verify which objects should persist.'],
  construct:['Layout and event sheet','Describe a trigger, conditions, picked instances and resulting actions for an event sheet.',
    'Check a second instance and layout restart for accidental global changes or retriggers.'],
  defold:['Collection and messages','Name the game object, collection and message or input path for one scene interaction.',
    'Verify focus and message order across loading and unloading a collection.'],
  gdevelop:['Scene events','Specify object selection, a scene event, behavior and variable scope for this interaction.',
    'Check frame-by-frame conditions for a repeated reward or a trigger that never resets.'],
  playcanvas:['Entity and scripts','Describe the entity hierarchy, script responsibilities and assets needed before the first input.',
    'Check startup and script teardown on a slow connection or resumed browser tab.'],
  'babylon-js':['Scene and assets','Set the camera, imported scene nodes, interaction and update ownership for a browser scene.',
    'Check asset readiness and cleanup of observers, materials and input when revisiting.'],
  'roblox-studio':['Experience structure','Describe the place, replicated state and split between presentation and authoritative gameplay decisions.',
    'Verify the outcome for a second test player, a character respawn and a rejoin.'],
  'ren-py':['Labels and choices','Map the scene to labels, a menu choice and persistent or per-run flags.',
    'Compare skip, rollback and load so the intended choices remain visible and effects happen once.'],
  'cocos-creator':['Node hierarchy','Plan the scene nodes, component connections and assets for an interactive screen or movement.',
    'Compare input, layout adaptation and lifecycle on the target aspect ratio after a scene change.'],
  monogame:['Game loop','Separate initialization, content loading, update and draw. Name the resource owner.',
    'Compare input and motion under a slow frame and a graphics device change.'],
  uefn:['Island interaction','Describe device or Verse responsibilities, the intended player action and round state.',
    'Compare an active player, a late participant and a new round in an authorized private session.'],
  o3de:['Entity composition','Describe the entity components, prefab boundary and data needed to make the scene reusable.',
    'Verify prefab overrides and the same interaction after processing the assets for the target.'],
  'web-game':['Browser interaction','Describe a portable update loop, input focus and local asset handling without requiring a particular framework.',
    'Check first input, resize, hidden-tab resume and a cold start on a touch device.'],
  'rpg-maker':['Map events','Set map event pages, conditions and the switch or variable recording a change.',
    'Verify the event page on map reentry and after loading before or after the choice.'],
  'custom-engine':['Runtime contract','Define a host-neutral initialization, update, input and draw boundary using only the supplied engine information.',
    'Give a minimal end-to-end probe for the actual host and identify the missing adapter or documentation.']
};
export const engines=Object.fromEntries(Object.entries(engineWork).map(([name,[label,plan,probe]])=>[name+'-specialist',[
  ['build',label,plan+' Include a first visible result.'],
  ['version','Version and dependency','Use only a supplied engine version. Identify the official reference or installed sample needed before relying on a version-specific feature.'],
  ['runtime','On-target comparison',probe]
]]));

export const engineering={
  'editor-automation-specialist':[
    ['operation','Editor operation','Define a bounded edit on a working copy. Include the expected initial state and exactly what should change.'],
    ['guard','Repeat behavior','Explain how to detect an already-applied edit and preserve a manual change.'],
    ['restore','Undo','Identify the reversible checkpoint and how to compare the restored state to the original.']
  ],
  'gameplay-systems-engineer':[
    ['model','State model','Sketch the smallest state machine for the player action. Give a trigger, guard and explicit transition.'],
    ['events','Events and ownership','Distinguish one-time commands from repeated updates. Name who owns the state and who reads it.'],
    ['reset','Recovery','Specify a pause, retry or load path where the controller returns to the correct state.']
  ],
  'npc-behavior-engineer':[
    ['action','Behavior rule','Specify a perception signal, remembered fact, decision and resulting action in one short situation.'],
    ['priority','Conflict resolution','Resolve two simultaneous goals. Include interruption and a bounded fallback for unreachable targets.'],
    ['debug','Visible diagnostic','Name one state value and transition reason the team can inspect without reading a private conversation.']
  ],
  'live-ai-character-engineer':[
    ['turn','Conversation boundary','Separate allowed character knowledge, player input and a proposed reply. Keep game-state changes under explicit game rules.'],
    ['memory','Memory policy','Define one useful, consented fact to retain with a reset rule. Avoid personal data and private instructions.'],
    ['offline','Offline behavior','Write a suitable fallback line and return control on timeout, cancellation or unavailable service.']
  ],
  'physics-engineer':[
    ['model','Physical model','Define units, bodies, constraints and the interaction that must look or feel convincing. Distinguish animation from simulated motion.'],
    ['step','Simulation step','Describe update ordering, contacts and a stable time-step strategy for a fast or stacked interaction.'],
    ['failure','Failure probe','Choose a measurable symptom such as drift, penetration or jitter and a controlled comparison.']
  ],
  'debugging-specialist':[
    ['repro','Smallest reproduction','Reduce the supplied symptom to an initial state, exact actions and expected result. Keep unknown observations explicit.'],
    ['hypotheses','Competing explanations','Give two plausible causes and one observation that separates them. Avoid declaring a cause without evidence.'],
    ['patch','Smallest change','Propose a reversible change and identify the nearby working behavior it must preserve.']
  ],
  'database-engineer':[
    ['record','Persistent record','Define the owner, key and minimal fields for one state change. Mark which data stays local or is ephemeral.'],
    ['write','Write and conflict','Specify transaction boundaries, duplicate handling and what a stale writer should see.'],
    ['recovery','Restore check','Give an upgrade and restore check that opens the same record with any required attachment.']
  ],
  'multiplayer-engineer':[
    ['event','Network interaction','Trace one player intention through authority, replication and visible confirmation for another player.'],
    ['ordering','Ordering and recovery','State which inputs may be predicted and how a delayed, duplicate or rejected input is reconciled.'],
    ['join','Rejoin state','Describe the minimal snapshot and update boundary for a late or returning participant.']
  ],
  'online-services-engineer':[
    ['flow','Session lifecycle','Map the player journey from entry to session, reconnection and leaving. Identify the authoritative service boundary.'],
    ['degraded','Degraded mode','Specify timeout, bounded retry, offline messaging and which actions remain available.'],
    ['privacy','Data boundary','Name the minimum identifiers required and how to avoid retaining secrets or unnecessary player data.']
  ],
  'tool-research-specialist':[
    ['criteria','Selection criteria','State the exact capability gap and must-have format, device and operating constraints.'],
    ['options','Candidate comparison','Compare plausible approaches on the same criteria. Explicitly mark unverified installation, costs and availability.'],
    ['trial','Small trial','Define one reversible trial with synthetic input and an observable result, without downloading or spending.']
  ],
  'documentation-researcher':[
    ['question','Documentation question','Narrow the issue to a product, release and feature boundary. Identify the official page or search terms required.'],
    ['evidence','Evidence status','Separate facts present in supplied documentation from assumptions. Never create a citation or version claim.'],
    ['confirm','Confirmation step','Propose a small version-specific compatibility test and what to record for the team.']
  ],
  'reddit-researcher':[
    ['query','Community search','Write a targeted query combining symptom, version and platform. Identify relevant first-hand experience to look for.'],
    ['signal','Community signal','Use supplied reports only. Separate anecdotes from repeated observations and name a competing explanation.'],
    ['verify','Independent check','Describe how a public claim could be checked against official guidance in an isolated example.']
  ],
  'forum-researcher':[
    ['scope','Forum trail','Identify the product forum, error terms and date or release boundary that distinguish relevant reports.'],
    ['condition','Matching conditions','Compare environment, reproduction steps and resolution status using only supplied evidence. Mark missing details.'],
    ['confirm','Verification','Give the maintainer question or official check that would distinguish a current fix from an outdated workaround.']
  ],
  'workarounds-and-fixes-specialist':[
    ['workaround','Reversible workaround','Propose a narrow, supported change on a copy that preserves data and existing protections. State its limitation.'],
    ['fix','Long-term fix','Explain which precondition or root cause must be confirmed before making the change permanent.'],
    ['undo','Retirement rule','Give a rollback step and an observable signal for removing the workaround.']
  ],
  'open-source-scout':[
    ['fit','Component fit','Define the interface and a candidate or source search that could close a specific gap. Keep unverified claims tentative.'],
    ['cost','Adoption check','Identify the license, dependencies, maintenance and platform evidence to inspect before adopting it.'],
    ['trial','Integration trial','Give a minimal example with synthetic data, a success criterion and an exit path if the dependency changes.']
  ],
  'world-streaming-engineer':[
    ['partition','Streaming layout','Divide the traversable space into load units. Specify activation distance or trigger and who owns cross-boundary objects.'],
    ['crossing','Boundary crossing','Trace fast travel or a camera cut through loading, collision readiness and cleanup of the previous area.'],
    ['pressure','Memory pressure','Propose what to unload first and what must stay resident to protect collision, state and the next camera move.']
  ],
  'live-operations-engineer':[
    ['rollout','Event plan','Describe an opt-in or staged event, player eligibility and a clear start, stop and recovery state.'],
    ['reward','Reward accounting','Specify a single-grant rule and how to reconcile a delayed claim or interrupted delivery.'],
    ['rollback','Stop condition','Choose an observable harm signal, a reversible response and what to preserve for affected players.']
  ]
};
