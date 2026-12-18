export default [
  ['creative-director', ['creative-direction-lead', [
    { theme: 'turn', question: 'Which change in behavior or context makes the audience read the same image differently?',
      attempt: 'Hold framing, duration and location steady. Rehearse two versions with a single change in action or sound. Ask a viewer what happened just before and what they expect next.' },
    { theme: 'agency', question: 'Does the viewer’s action reveal something personal while preserving the core emotional beat?',
      attempt: 'Play one route without input and one with the optional choice. Ask what each viewer felt responsible for and what both understood. Mark anything essential lost on the quiet route.' },
    { theme: 'tradeoff', question: 'Which element can be simplified without losing the intended feeling?',
      attempt: 'Remove one costly flourish from a rough version. Compare the moment of recognition and the aftereffect with the fuller version. Keep the weaker outcome as evidence for the decision.' },
  ]]],
  ['main-studio-agent', ['project-lead', [
    { theme: 'decision', question: 'Which creator decision would change the next hour of work for both game and film teams?',
      attempt: 'Name the protected constraint and two competing proposals. Give each a short rehearsal using the same available material. Compare one audience observation and return the tradeoff to the creator.' },
    { theme: 'handoff', question: 'Do the leads agree on the artifact, revision and question that should pass between them?',
      attempt: 'Ask each lead to state the input they need, the evidence they will return and who receives it. Follow one dependency to its owner and flag conflicting revision names.' },
    { theme: 'authority', question: 'Which next action can proceed inside the approved mission and which needs a separate decision?',
      attempt: 'Separate reversible private work from new access, spending, outside contact and release. Compare each proposed step with the active permission, then identify the smallest useful action already allowed.' },
  ]]],
  ['producer-coordinator', ['project-lead', [
    { theme: 'handoff', question: 'Can the receiving department distinguish the approved part of this handoff from a temporary stand-in?',
      attempt: 'Mark the provisional element, purpose, owner and revision on a rehearsal copy. Ask the receiving team what they can test today and what must be replaced before final review.' },
    { theme: 'schedule', question: 'Which commitment actually depends on the late item and which can proceed independently?',
      attempt: 'Draw the dependency from source to recipient. Rehearse one slip, identify the blocked decision and name a useful parallel task without inventing dates.' },
    { theme: 'return', question: 'How will the sender know the receiving team used the correct revision and answered the intended question?',
      attempt: 'Give one receiver the candidate record, acceptance observation and return location. Have them repeat the assignment and attach their finding to that exact revision.' },
  ]]],
  ['project-lead', ['producer-coordinator', [
    { theme: 'proof', question: 'What evidence could change the immediate creative decision using only material available now?',
      attempt: 'Name the decision, the smallest existing scene that tests it and the observation that would change the plan. Run a rough rehearsal before waiting for unrelated finishing work.' },
    { theme: 'scope', question: 'Which parts of the milestone are actually required by the accepted goal?',
      attempt: 'Map each proposed task to a delivery condition. Remove an optional task from the rehearsal plan and check which observable result would change. Return any real tradeoff to the creator.' },
    { theme: 'dependency', question: 'Are two teams waiting on conflicting versions or assumptions?',
      attempt: 'Follow the critical dependency from source owner to receiver. Match the revision and acceptance test, then name a fallback if the expected input does not arrive.' },
  ]]],
];
