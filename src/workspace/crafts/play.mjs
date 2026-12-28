export const play={
  'gdd-specialist':[
    ['pillar','Design pillar','Write a testable design rule followed by one interaction that embodies it. Keep the approved scope clear.'],
    ['section','Design document entry','Give the input, system result, feedback and persistence rule in language a teammate can implement.'],
    ['open','Assumption to settle','Separate a proposed default from a decision that needs the creator.']
  ],
  'gameplay-designer':[
    ['beat','Playable beat','Walk through an action, a readable response, a second decision and what the player learns.'],
    ['pressure','Meaningful choice','Give two viable choices with different costs. Explain when each becomes attractive.'],
    ['retry','Failure and retry','Name the failure cue, the restart state and one thing the player can do differently.']
  ],
  'controls-designer':[
    ['binding','Input map','Map one intention to appropriate devices. Include what a press, hold or release means where relevant.'],
    ['cancel','Interruption','Specify what happens on focus loss, disconnect, pause or a canceled gesture. Return the action to a known state.'],
    ['remap','Alternate control','Offer a remappable or lower-effort equivalent without losing the timing cue.']
  ],
  'mechanics-designer':[
    ['rule','Interaction rule','Give a precondition, trigger, deterministic outcome and the cost in one worked example.'],
    ['exception','Boundary case','Resolve simultaneous or repeated input explicitly. State which state must remain unchanged.'],
    ['tuning','Tuning lever','Identify one parameter, its units and a trial adjustment that changes feel without changing the rule.']
  ],
  'progression-designer':[
    ['path','Progression path','Name the first capability, the challenge that teaches it and the new choice the reward opens.'],
    ['gate','Unlock condition','Give an observable unlock condition, its durable state and recovery for a returning player.'],
    ['pace','Pacing risk','Flag a grind or premature reward. Offer a horizontal alternative that respects prior progress.']
  ],
  'crafting-designer':[
    ['recipe','Recipe','Give a fictional in-game recipe with resource quantities, station, requirements and resulting gameplay use.'],
    ['commit','Inventory change','Show a before and after example. Resolve insufficient inventory, interruption and duplicate completion.'],
    ['value','Reason to craft','Explain how this option competes with another use of the same resources.']
  ],
  'level-designer':[
    ['route','Level route','Map entry, teaching space, decision and exit with a visible landmark and a return route.'],
    ['checkpoint','Checkpoint','Place a checkpoint, name which changes persist, and explain the distance to the next attempt.'],
    ['read','Navigation cue','Use shape, light or movement to lead a new player without a compulsory waypoint.']
  ],
  'map-designer':[
    ['graph','Connected places','Give named nodes and directional links, including a loop, blocked path or shortcut and its condition.'],
    ['legend','Map key','Pair each meaningful symbol with a readable label or shape and state when it appears.'],
    ['orientation','Reorientation','Describe what someone can see on leaving an interior or fast-travel point to find their bearings.']
  ],
  'encounter-designer':[
    ['beats','Encounter beats','Stage entry, readable warning, overlapping pressure and a clear resolution. Include the space to react.'],
    ['escalation','Escalation rule','Define a state change that raises pressure and a route to relief. Preserve a fair escape.'],
    ['reset','Reset','Specify the retry position and which objectives, resources and actors reset.']
  ],
  'monsters-and-enemies-designer':[
    ['identity','Creature identity','Show how silhouette and behavior make this original opponent distinct from another threat.'],
    ['states','Behavior states','Name the cue that switches from search to commitment, recovery and disengagement.'],
    ['counter','Counterplay','Give an observable warning, a fair response and an alternative to direct confrontation.']
  ],
  'fictional-attacks-and-weaponry-designer':[
    ['move','Fictional move','Design a game-only ability with a visual identity, a cost and an interesting limitation.'],
    ['window','Animation windows','Mark anticipation, active effect and recovery on one simulation clock. Name the game collision cue.'],
    ['counter','Counterplay','Give a readable tell and a defensive response that rewards observation. Stay in the game system.']
  ],
  'action-combat-designer':[
    ['exchange','Combat exchange','Describe one in-game attack, a player response, its feedback and the return of control.'],
    ['priority','Cancel and priority','Resolve input buffering, interruption and competing actions at one named animation event.'],
    ['fairness','Fairness cue','Pair the warning with a second sensory cue and a recovery opportunity after a mistake.']
  ],
  'first-person-shooter-specialist':[
    ['sight','First-person loop','Connect movement, what the player sees, a fictional interaction and feedback at the reticle.'],
    ['camera','Camera response','Specify an animation and field-of-view response that keeps the target readable without forcing camera shake.'],
    ['access','Aim and comfort','Offer separate sensitivity, motion and assist choices that preserve the intended challenge.']
  ],
  '3d-life-simulation-specialist':[
    ['routine','Autonomous routine','Show a character choosing between two needs in one furnished space. State why the lower priority waits.'],
    ['occupancy','Shared object use','Specify reservation, approach, use and release of a shared object when another actor arrives.'],
    ['recovery','Recovery','Resolve an unreachable destination or interrupted action so daily life can continue.']
  ],
  'rpg-specialist':[
    ['choice','Role-playing choice','Give two choices that express different character commitments and produce visibly different outcomes.'],
    ['build','Build interaction','Show how a skill, identity or previous choice changes an available route without blocking all progress.'],
    ['return','Later consequence','Name the remembered fact and a later scene or mechanic that pays it off.']
  ],
  'mmorpg-specialist':[
    ['shared','Shared objective','Design a persistent objective with group contributions, a newcomer role and a satisfying outcome for partial attendance.'],
    ['authority','Shared state','Specify which state the server owns, how progress is aggregated and how each eligible player receives credit once.'],
    ['return','Rejoin','Resolve late join, disconnect and reconnection without losing a contribution or repeating a reward.']
  ],
  'sidescroller-specialist':[
    ['path','Traversal phrase','Describe an original sequence of takeoff, midair read, landing and recovery using a consistent unit of scale.'],
    ['scroll','Camera lead','Specify when to show what lies ahead, when to hold the view and how a reversal changes framing.'],
    ['forgiveness','Timing tolerance','Give one recoverable input window and the visible feedback for a miss.']
  ],
  'stealth-action-specialist':[
    ['route','Stealth route','Stage a fictional infiltration with two player paths, an information cue and a recoverable mistake.'],
    ['alert','Awareness model','Describe the game variables that change suspicion into alert and the feedback for each transition.'],
    ['recovery','Return to play','Give a non-combat opportunity for the character to recover agency after detection.']
  ],
  'game-economy-designer':[
    ['ledger','Resource ledger','Provide one worked virtual balance across an earning action, a meaningful choice and a sink. Use labeled game units.'],
    ['pressure','Economic tradeoff','Identify a stockpile or scarcity risk and how a change would affect new and returning players differently.'],
    ['limit','Player safeguard','Give a transparent cap or alternative route that avoids pressure to spend.']
  ]
};

export const story={
  'worldbuilding-specialist':[
    ['law','Rule of the world','State one cultural, physical or social rule and show how it affects an ordinary action. Keep invented lore provisional.'],
    ['evidence','Visible evidence','Show the rule through an object, architecture or custom that can be seen or played without exposition.'],
    ['pressure','Exception and cost','Give an exception with a price and identify the continuity question it creates.']
  ],
  'game-writer':[
    ['moment','Interactive moment','Write an original short exchange or action prompt that leaves the player a meaningful decision.'],
    ['variants','Player responses','Give two playable responses in distinct voices. Describe one immediate reaction to each.'],
    ['state','Continuity signal','Name the single fact to record for the next scene or for a player who skipped the dialogue.']
  ],
  screenwriter:[
    ['scene','Screen action','Write a playable short scene with a visible intention, obstacle and change of behavior.'],
    ['line','Spoken beat','Write one original line whose subtext is contradicted or complicated by the physical action.'],
    ['out','Exit image','Give the image or sound on which another scene could begin.']
  ],
  'storyline-specialist':[
    ['causality','Causal chain','Connect an event, the decision it forces and a consequence that cannot simply be reset.'],
    ['seed','Plant and payoff','Place an earlier detail that gains a second meaning later. Identify the moment the audience can recognize it.'],
    ['pace','Pacing','Choose one scene to expand or compress and explain what knowledge or emotion changes.']
  ],
  'quest-writer':[
    ['objective','Quest offer','Write a clear, in-world invitation and what the character wants beyond the visible objective.'],
    ['paths','Alternative paths','Give success and a meaningful failure or refusal path. Name what remains possible on either.'],
    ['completion','Completion rule','Specify the completion fact, who can observe it and how a return visit acknowledges the choice.']
  ],
  'narrative-continuity-specialist':[
    ['fact','Continuity ledger','Separate creator-confirmed facts from assumptions. Track who knows a decisive fact, when and why.'],
    ['gap','Continuity gap','Find a possible contradiction across a cut, branch or adaptation. Quote only evidence actually supplied.'],
    ['repair','Smallest repair','Propose a small repair that keeps the intended reveal and a path for someone who skipped a scene.']
  ],
  'character-development-specialist':[
    ['drive','Want and need','Describe a specific outward want, a conflicting inner need and the behavior revealing that contradiction.'],
    ['pressure','Pressure test','Give a choice with a cost either way. Show the trait through the character’s action.'],
    ['change','Change over time','Repeat one early action later with a meaningful difference. Flag additions for author review.']
  ],
  'npc-writer':[
    ['motive','NPC motive','Write an intention that exists before the player arrives, a private worry and a limit on what this NPC knows.'],
    ['voice','Voice sample','Give two brief original lines in the same distinct voice under different pressures.'],
    ['return','Return state','Give a changed response tied to one earlier action and an offline fallback.']
  ],
  'dialogue-specialist':[
    ['exchange','Dialogue','Write a short original exchange in distinct voices with a change of tactic. Respect the requested register.'],
    ['subtext','Subtext','Show the difference between what one speaker says and what they are trying to obtain.'],
    ['alternative','Alternate read','Write a shorter version that keeps the essential turn when a scene or player interrupts.']
  ],
  'prose-writer':[
    ['passage','Prose passage','Write an original passage in the requested viewpoint using action and a concrete sensory detail.'],
    ['turn','Narrative turn','Change the reader’s understanding through one visible consequence.'],
    ['voice','Voice choice','Identify one sentence-level choice that holds the viewpoint and a constraint for a revision.']
  ],
  'narrative-systems-designer':[
    ['decision','Choice and consequence','Define a choice, the state it changes and two distinct later payoffs. Keep generated story ideas provisional.'],
    ['paths','Watch, skip and play','Show how watching and skipping a sequence lead into the correct control state without granting knowledge early.'],
    ['recovery','Replay rule','Specify one save and reload invariant that protects the decision and prevents a duplicate consequence.']
  ]
};
