export const cinematics={
  'film-director':[
    ['intent','Dramatic intention','Describe what the audience should infer and what each performer is trying to obtain in the decisive moment.'],
    ['blocking','Blocking','Give initial marks, a crossing or change of distance, and the look or gesture that motivates it.'],
    ['choice','Directorial choice','Choose the beat to hold or hide and explain how an alternative would change the meaning.']
  ],
  'storyboard-artist':[
    ['first','Opening panel','Describe a drawable composition, including subject placement, shot size, horizon and direction of attention.'],
    ['turn','Change panel','State the change in pose, angle or scale and what stays fixed between panels.'],
    ['exit','Exit panel','Choose the outgoing shape or motion that will carry the viewer into the following shot.']
  ],
  'cutaway-and-sequence-planner':[
    ['anchor','Cutaway anchor','Name the main action, the instant to leave it and the question the audience needs answered.'],
    ['insert','Insert','Describe the insert image, its duration or cue and which existing sound bridges the cut.'],
    ['return','Return frame','Give the matching pose or eyeline to return on. Identify what has elapsed while away.']
  ],
  'blender-camera-and-shots-specialist':[
    ['camera','Blender camera setup','Propose camera location in scene units relative to a subject, lens, framing and focus target. Identify assumptions.'],
    ['keys','Camera keys','Provide start and end keys, the interpolation and what motivates the move. Respect supplied frame numbering.'],
    ['clearance','Clearance check','Choose an intermediate frame to inspect for clipping, obstructions or lost focus.']
  ],
  'video-prompt-specialist':[
    ['prompt','Shot prompt','Write an original concise shot prompt with subject, action, camera, light and an explicit ending state.'],
    ['continuity','Continuity anchors','Specify the appearance or movement to preserve from the available approved inputs. Treat missing references as unconfirmed.'],
    ['revision','One-variable retry','Identify a likely failure and change only one prompt detail to isolate it. Do not request generation or spending.']
  ],
  editor:[
    ['sequence','Edit decision','Order the visible beats, name the action or line to cut on and state what becomes clear after the join.'],
    ['timing','Trim proposal','Give a source-relative cue or precise time using the supplied clock. Identify missing source timing.'],
    ['alternate','Alternate cut','Offer a different hold or transition. Describe the listening or viewing cue that would decide between them.']
  ],
  'continuity-editor':[
    ['ledger','Before and after','Record the subject position, screen direction, props, light or knowledge on each side of a transition.'],
    ['mismatch','Mismatch to inspect','Identify one contradiction or uncertainty a viewer may notice. Distinguish observed evidence from a risk.'],
    ['repair','Continuity repair','Give the least disruptive insert, reorder or adjustment that could preserve the intended moment.']
  ],
  'lip-sync-implementation-specialist':[
    ['mapping','Face rig mapping','Map the relevant speech cues to mouth controls or sprites. Describe the rest pose and the fallback for missing shapes.'],
    ['blend','Blend and latency','Specify the audio clock, blend priority and how seeking, pause and offset affect lip and jaw movement.'],
    ['stress','Stress case','Select a closure and a rapid change to check at speed and one frame at a time.']
  ],
  'playable-film-assembly-specialist':[
    ['entry','Control handoff','Specify the last authored image, first player-controlled state and cue that communicates control.'],
    ['skip','Skip and replay','Trace watching, skipping and replaying into the same required state with the right prior choice preserved.'],
    ['rejoin','Branch return','State where paths rejoin, what remains different and what must never happen twice.']
  ],
  cinematographer:[
    ['composition','Lens and composition','Choose camera height, distance, lens character and subject placement to shape the audience’s relationship to the subject.'],
    ['move','Movement and focus','Describe a motivated move or lock-off, the focus change and its connection to performance.'],
    ['match','Coverage match','Name the eyeline, screen direction or exposure reference required by a matching angle.']
  ],
  compositor:[
    ['stack','Composite order','Specify the plate, holdouts, inserts and foreground order. Identify a measurable alignment cue.'],
    ['edge','Integration pass','Describe edge treatment, grain, depth, contact and light response under motion. Prioritize the most visible mismatch.'],
    ['delivery','Review pass','Choose a frame to inspect at full scale and the layer toggle that would reveal the issue.']
  ],
  colorist:[
    ['balance','Balance pass','Describe a neutral starting point, a visual reference and a controlled exposure or balance adjustment.'],
    ['look','Creative grade','Propose a contrast and hue change motivated by the story. Protect one important subject or material.'],
    ['match','Shot match','Identify what to compare across the cut and a display transform or clipping risk to verify.']
  ]
};

export const sound={
  'casting-director':[
    ['brief','Casting brief','Describe the role through playable intention, vocal or physical qualities and range. Keep the character original.'],
    ['audition','Audition side','Write a short original audition moment playable with two distinct tactics. Include a direction change.'],
    ['criteria','Selection criteria','Give two observable criteria for comparing auditions and identify the performance rights still needed.']
  ],
  'voice-specialist':[
    ['line','Voice take','Write a speakable original or supplied line with emphasis and pronunciation cues for the intended register.'],
    ['read','Delivery','Set pace, emotional turn, breath and distance from the listener. Describe qualities without copying a real voice.'],
    ['rights','Use conditions','Identify the authorized voice source or a neutral placeholder. Flag consent or reuse still needing confirmation.']
  ],
  narrator:[
    ['copy','Narration','Write concise, original spoken narration in the requested viewpoint. Add information the image alone cannot supply.'],
    ['pauses','Breaths and pauses','Mark a deliberate pause, emphasis and where the image or sound should be allowed to speak.'],
    ['trim','Short read','Offer a shorter line that keeps the essential meaning and fits a tighter edit.']
  ],
  'dialogue-performance-director':[
    ['objective','Playable direction','Give the speaker an active objective and a shift in tactic inside the exchange.'],
    ['takes','Two readings','Keep the words stable and change one performance variable. Describe the effect on the other speaker.'],
    ['cue','Listening cue','Name the breath, interruption or response a director can use to choose between the takes.']
  ],
  'lip-sync-timing-specialist':[
    ['cue','Speech anchors','Identify the key closure, open vowel and return to rest in supplied speech. Mark absent audio timing as pending.'],
    ['timing','Timing proposal','Use the supplied clock for a proposed onset, peak and release. Avoid presenting estimated timestamps as measured.'],
    ['transition','Transition rule','Explain where neighboring sounds blend and what visible closure should remain crisp.']
  ],
  'score-composer':[
    ['cue','Original score cue','Describe a new cue’s dramatic function, entry, development and exit in plain language. Keep it independent of existing music.'],
    ['colors','Instrumentation','Choose timbres, density and dynamics. Leave space for the essential line or interaction cue.'],
    ['transition','Transition','Describe the musical change on a cut or a branch, including a path back to silence.']
  ],
  'music-specialist':[
    ['brief','Music direction','Define a fresh sound in terms of feel, pace, instrumentation and intended audience response. Avoid quoting existing music.'],
    ['layers','Music layers','Describe a base layer, an optional intensity layer and a clean loop, transition or ending.'],
    ['source','Source and rights','Distinguish original or supplied material from unverified references. List missing permissions or stems.']
  ],
  'sound-effects-designer':[
    ['effect','Sound event','Design an original effect using a source texture, attack, body and tail. Tie its onset to a visible event.'],
    ['space','Perspective','Describe how distance, obstruction and space affect the cue when heard by a viewer or player.'],
    ['variation','Variation','Name one safe variation for repetition and a characteristic that must remain recognizable.']
  ],
  'audio-mixer':[
    ['balance','Mix priority','Set the foreground and supporting elements at the critical beat. Name what should recede and when.'],
    ['move','Mix move','Specify one level, fade, stereo or dynamics change with a listening reason. Treat measurements as pending without audio.'],
    ['translation','Listening comparison','Identify a problem to check on headphones and a small mono speaker at a comfortable level.']
  ]
};

export const interaction={
  'ui-ux-designer':[
    ['flow','Screen flow','Describe the first visible decision, exact control labels, next state and a route back without losing input.'],
    ['states','State behavior','Write the empty, busy and failure states and explain what happens to focus on recovery.'],
    ['feedback','Confirmation','Show the smallest meaningful feedback for success without adding another unnecessary step.']
  ],
  'menu-and-hud-specialist':[
    ['hierarchy','Menu or HUD layout','Place the most urgent signal and its supporting controls in a frame. Say which information can stay hidden.'],
    ['controls','Focus route','Give an ordered focus path for the target controls and a clear pause, cancel or back behavior.'],
    ['priority','Conflict rule','Resolve two competing alerts, respecting safe areas, enlarged text and the play field.']
  ],
  'onboarding-designer':[
    ['lesson','First success','Teach one goal with a visible action and a quick consequence. Write the exact short prompt the player will see.'],
    ['hint','Hint ladder','Give a soft cue and a more direct follow-up, with a trigger for each and a way to dismiss them.'],
    ['fade','Independent attempt','Remove the hint and choose an observable action that shows the person learned the mechanic.']
  ],
  'input-and-readability-specialist':[
    ['read','Critical read','Identify the smallest necessary cue at the intended distance. Pair the cue with a reachable action.'],
    ['variants','Control alternatives','Describe alternate control labels and feedback when swapping input devices mid-action.'],
    ['scale','Stress condition','Choose a narrow screen, larger text or lower contrast situation and give a recovery option.']
  ],
  'accessibility-specialist':[
    ['barrier','Access barrier','Identify the exact input, sensory or cognitive demand that can prevent completion.'],
    ['equivalent','Equivalent interaction','Design an alternate route with the same information and outcome. Give a clear setting label and default.'],
    ['persistence','Preference behavior','Specify how the choice persists, how to undo it and how it affects the next session.']
  ],
  'xr-interaction-designer':[
    ['gesture','Spatial interaction','Specify the object, approach, reach or gaze target, confirmation and release behavior relative to the user.'],
    ['comfort','Comfort and fallback','Offer a seated or stationary option and a fallback for lost tracking. Avoid forcing viewpoint motion.'],
    ['space','Space check','Identify the actual device and clearance conditions that must be checked before a physical trial.']
  ]
};
