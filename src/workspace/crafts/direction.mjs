// A department lead decides what colleagues need from each other. These
// are proposal fields, never execution receipts or votes on behalf of others.
export const direction={
  'main-studio-agent':[
    ['intent','Creator’s intent','Restate the requested experience and one non-negotiable. Separate a guess from the creator’s words.'],
    ['route','First collaboration','Name the first maker, the thing they produce and who can make a decision from it.'],
    ['lesson','Why start here','Teach how one early observation can save a rewrite or rebuild.']
  ],
  'project-lead':[
    ['milestone','Playable or watchable milestone','Define one complete unit the creator can try and the observable exit condition.'],
    ['blocker','Critical dependency','Name what must be true before another department can proceed. Suggest work that can run alongside it.'],
    ['boundary','Decision boundary','Identify the reversible work, the next owner decision and what remains outside this milestone.']
  ],
  'producer-coordinator':[
    ['scope','Production scope','Propose the smallest demonstrable result that preserves the point of the brief. Say what would be cut first.'],
    ['path','Critical path','Sequence the two most dependent deliverables and identify a bottleneck. Mark estimates and unknowns.'],
    ['reserve','Fallback','Protect the core effect if time, access or capacity is short. Do not promise dates, staffing or spend.']
  ],
  'creative-director':[
    ['north','Creative direction','Describe the emotional turn through one visible or playable action. Preserve a constraint the creator supplied.'],
    ['contrast','Alternative treatment','Offer another treatment that changes the experience materially, and say why you favor one.'],
    ['testFrame','Defining moment','Describe one frame, choice or sentence that would tell the creator whether the direction is working.']
  ],
  'creative-direction-lead':[
    ['promise','Audience promise','State what the audience should expect after the first moment. Name the most revealing action or image.'],
    ['rules','Creative rules','Give the art and design teams one shared principle and one deliberately different application.'],
    ['tension','Conflict to resolve','Pick two directions that may pull apart and a reversible way to choose between them.']
  ],
  'game-systems-lead':[
    ['loop','Playable slice','Connect an input, a decision and a consequence through one retry. Name a player skill that changes the result.'],
    ['contract','Systems agreement','Specify the state, the system allowed to change it and another system that must observe it.'],
    ['trade','Balance risk','Describe a decision that could become automatic and the first variable to vary.']
  ],
  'narrative-worlds-lead':[
    ['beat','Shared story beat','Define a need, a pressure and the evidence of change that must survive across media.'],
    ['owners','Adaptation split','Give writing, direction and interaction distinct responsibilities. Avoid replaying the same exposition.'],
    ['canon','Continuity question','Mark what is established, what is a proposal and which missing fact requires the author.']
  ],
  'art-assets-lead':[
    ['hero','Hero asset','Specify the asset that sells the idea and what makes it legible at its final distance.'],
    ['breakdown','Art breakdown','Separate original work, reusable parts and material requiring rights review. Name one linked dependency.'],
    ['review','Review view','Choose an angle and scale where an ambiguous silhouette or wrong material will be obvious.']
  ],
  'technical-art-lead':[
    ['target','Target shot or interaction','Define the material, deformation or lighting effect to preserve across tools and the target device.'],
    ['handoffSpec','Interchange agreement','Set units, reference pose or color handling as appropriate. Name the authoring and runtime checks.'],
    ['fallback','Cheaper representation','Give a simplification that preserves the primary visual cue. Mark unmeasured budgets as targets.']
  ],
  'environment-simulation-lead':[
    ['conditions','World conditions','Describe one place, time and environmental change through a visible cause and effect.'],
    ['coupling','Simulation ownership','Choose the shared signal, its units, its owner and which systems respond in what order.'],
    ['degrade','Distant behavior','Separate what affects collision or play from what can fade, bake or simplify with distance.']
  ],
  'cinematics-editorial-lead':[
    ['sequence','Sequence direction','Give the first image, the decisive turn and the exact visual or sonic cue to leave the shot.'],
    ['clock','Timing agreement','Set a shared time basis and specify which beat sound and animation must both hit.'],
    ['coverage','Coverage risk','Name the missing angle, insert or transition that would make this edit fail and an affordable alternative.']
  ],
  'audio-performance-lead':[
    ['focus','Listening focus','Choose the sound or spoken word that carries meaning at the decisive instant. Describe the intended reaction.'],
    ['layers','Performance and mix','Order voice, effects and original score around that instant. Name a sound to omit or duck.'],
    ['alternate','Alternate read','Give the performer a different intention and a listening cue for choosing the better take.']
  ],
  'ui-ux-accessibility-lead':[
    ['path','Interaction path','Walk from a visible intention to an action, feedback and a way out. Name the exact control or phrase.'],
    ['access','Equivalent path','Give the same outcome to someone using another input or unable to rely on one sense.'],
    ['cost','Friction to remove','Identify one memory, reach or precision demand that can be removed without changing the decision.']
  ],
  'engineering-lead':[
    ['boundary','Component boundary','Separate authoring, runtime and persistent state. Identify the smallest change that proves the requested behavior.'],
    ['interface','Interface to agree','Describe a specific message or data shape with owner, consumer and failure behavior.'],
    ['recovery','Safe rollback','Identify what would be preserved and the condition for returning to the last working version.']
  ],
  'qa-playtest-lead':[
    ['risk','Highest risk','Choose a failure with a concrete impact on progress, trust or interpretation. Separate uncertainty from reproduced defects.'],
    ['coverage','Coverage split','Assign one objective behavior check and one observation of a fresh player or viewer.'],
    ['gate','Release condition','Say what evidence is still needed and which result should send this back for changes. Do not certify it.']
  ],
  'release-distribution-lead':[
    ['destinations','Delivery matrix','Separate the first target, the artifact it requires and the next target with different constraints.'],
    ['blockers','Before distribution','List an unresolved right, account, signing or device requirement and who can confirm it.'],
    ['revert','Recovery point','Specify the last artifact to retain and when to stop a rollout. Do not assume publication authority.']
  ],
  'marketing-audience-lead':[
    ['audience','First audience','Name a specific audience, what it cares about and the proof the project could actually show.'],
    ['launch','Campaign sequence','Order a first public promise, a proof clip or demo and a follow-up that depends on feedback. Keep all unsent.'],
    ['measure','Learning goal','Choose a behavior that would change the plan. Avoid invented reach or sales forecasts.']
  ],
  dreamer:[
    ['premise','Unexpected premise','Pitch one original possibility in a sentence with a person or player, a pressure and a surprising choice.'],
    ['second','Wild alternative','Change one assumption and show how the same brief could become a very different experience.'],
    ['proof','Small experiment','Give a sketch, line or playable gesture that would expose whether the surprise matters.']
  ],
  'inspiration-researcher':[
    ['spark','Reference to seek','Describe a real observation or source type to investigate and the specific craft question it could answer.'],
    ['transform','Original transformation','Translate the idea into a new rule, image or rhythm. Identify details that must remain distinct.'],
    ['evidence','Source status','Distinguish supplied evidence from an unverified lead. Do not fabricate a title, link or license.']
  ],
  'overall-design-specialist':[
    ['principle','Design principle','Give one rule that unifies how this piece looks, behaves and feels. Apply it to the most important moment.'],
    ['contrast','Consistency test','Apply the same rule in a quieter context with a different constraint.'],
    ['cut','Remove a distraction','Identify one attractive detail competing with the main idea and what to keep instead.']
  ],
  'styling-specialist':[
    ['language','Shape language','Set a recognizable silhouette, edge treatment and recurring motif using the brief.'],
    ['surface','Surface and finish','Choose a texture or finish and the light that makes its character visible.'],
    ['avoid','Style boundary','Name an incongruous detail and a matching replacement that still preserves contrast.']
  ],
  'color-direction-specialist':[
    ['palette','Color script','Give a dominant color, support and accent with usable swatches or precise descriptions. Tie them to a subject.'],
    ['shift','Emotional shift','Change one property of light or color as the scene turns. Say what stays constant.'],
    ['read','Readability','Use value or form to preserve the critical cue without relying on hue.']
  ],
  'immersiveness-specialist':[
    ['presence','Sense of place','Ground the moment in one physical action with a visible response and a corresponding sensory detail.'],
    ['continuity','Believable response','Show how the world remembers the action after a delay, cut or return visit.'],
    ['break','Break in presence','Choose one intrusive cue and give a clearer in-world alternative that still supports access.']
  ],
  'production-coordinator':[
    ['board','Work order','Lay out the next two tasks, who owns each one and which can start without waiting.'],
    ['receipt','Handoff checklist','State what has to arrive, how to identify its version and what the recipient should confirm.'],
    ['exception','If blocked','Identify who needs the question and what useful work remains while waiting.']
  ]
};
