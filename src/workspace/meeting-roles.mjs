// These are jobs for real roles in the Studio roster. Each recipient uses
// their own skill and contribution form, including on a later review.
export const chair='project-lead';
export const director='creative-director';
export const producer='producer-coordinator';
export const main='main-studio-agent';

export const departmentJobs={
  'creative-direction-lead':'Give the audience one promise and name the choice that would break it.',
  'game-systems-lead':'Turn the idea into one player decision with visible feedback and a cost.',
  'narrative-worlds-lead':'Pick a beat that changes a character’s next choice. Flag one continuity risk.',
  'art-assets-lead':'Identify one defining asset and how to test its silhouette and materials.',
  'technical-art-lead':'Choose the hardest image or motion and a cheaper way to prove the effect.',
  'environment-simulation-lead':'Describe a change in the world and how the cast or player responds to it.',
  'cinematics-editorial-lead':'Stage a reveal. Explain where to cut and what the audience must see.',
  'audio-performance-lead':'Choose the sound or performance cue that changes how the moment reads.',
  'ui-ux-accessibility-lead':'Walk through one interaction with two input or perception needs in mind.',
  'engineering-lead':'Find the integration most likely to fail. Give a small reproducible check.',
  'qa-playtest-lead':'Pick a failure the team might miss. Describe how to reproduce and observe it.',
  'release-distribution-lead':'Compare the requested targets and flag a delivery requirement to prove first.',
  'marketing-audience-lead':'Define the first audience and an honest hook we could test with them.'
};

export const meetingJobs={
  [director]:'Give two contrasting treatments and recommend one concrete moment.',
  ...departmentJobs,
  [producer]:'Reconcile dependencies. Propose the smallest complete test and a fallback.',
  [main]:'Resolve one tension. Name the first specialist, their output and who checks it.'
};


export const studioTable=[
  [director,'Pitch two treatments. Pick one.'],
  ['narrative-worlds-lead','Find the beat that changes a choice.'],
  ['art-assets-lead','Pick a defining shape and material.'],
  ['audio-performance-lead','Cue the reveal with sound or voice.'],
  ['game-systems-lead','Set a player choice and its cost.'],
  ['environment-simulation-lead','Show a change in the world.'],
  ['technical-art-lead','Find a cheaper way to show it.'],
  ['ui-ux-accessibility-lead','Plan a second way to read a cue.'],
  ['qa-playtest-lead','Name a likely failure and a check.'],
  ['marketing-audience-lead','Find an audience and a hook.'],
  ['cinematics-editorial-lead','Cut the beat, asset and cue together.',
    ['narrative-worlds-lead','art-assets-lead','audio-performance-lead']],
  ['engineering-lead','Connect play, world and visuals.',
    ['game-systems-lead','environment-simulation-lead','technical-art-lead']],
  ['release-distribution-lead','Weigh access, risk and audience.',
    ['ui-ux-accessibility-lead','qa-playtest-lead','marketing-audience-lead']],
  ['creative-direction-lead','Keep the promise in film and play.',
    [director,'cinematics-editorial-lead','engineering-lead']],
  [producer,'Scope one small test for release.',
    ['cinematics-editorial-lead','engineering-lead','release-distribution-lead']],
  [main,'Settle a tradeoff. Pick a next step.',
    ['release-distribution-lead','creative-direction-lead',producer]]
];
export const tableJobs=Object.fromEntries(studioTable);

export const meeting={
  title:'Meet the department heads',lead:chair,
  goal:'Compare directions and agree on one piece to try first.',
  test:'How will the creator see or feel the difference?',
  jobs:[director,'narrative-worlds-lead','art-assets-lead',producer,main].map(id=>[id,meetingJobs[id]])
};
