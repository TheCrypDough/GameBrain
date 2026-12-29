// Each pass has its own deliverable, even when the same model serves two artists.
export const finishingNotes=Object.freeze({
  'craft-inbetween-artist':'Keep both end poses. Protect the contact and redistribute existing holds only when allowed.',
  'craft-animation-cleanup-artist':'Register on the held point. Distinguish intentional line motion from accidental drift.',
  'craft-ink-and-paint-artist':'Keep palette choices and transparent gaps separate. Respect the approved color model.',
  'craft-background-painter':'Match horizon, light and action area. Check the full sideways movement and both extremities of play.',
  'craft-2d-effects-animator':'Propose one drawn accent tied to a visible cause. Avoid covering important silhouettes or adding an unrequested event.',
  'craft-animation-checker':'Only the creator can approve the result. Without frames, give a verification plan and make no pass, defect or playback claim.'
});

// Keep an event-only brief anchored to the action. The local model can
// avoid digits when the request also contains no numbered landmarks. Both
// local and connected answers get the more specific clock check below.
const clock=/\b(?:f\d+|frames?\s*(?:#\s*)?(?:\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)|(?:\d+(?:[.,]\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|hundred|half a|quarter of a)[ -]?(?:frames?|fps|seconds?|minutes?|milliseconds?|ms|secs?)|\d+:\d\d(?::\d\d)*|\d+(?:\.\d+)?s)\b/iu;

// Check the form of the clock, without rewriting the creator's text.
// Models sometimes emit a circled digit or a non-Latin numeral when a
// structured field excludes ASCII digits. Handle both in either direction.
export const usesClock=value=>typeof value==='string'&&clock.test(
  value.replace(/\p{N}/gu,'0').normalize('NFKC')
);
export function timingPolicy(packet){
  const inputs=[packet.brief,packet.assignment,...Object.values(packet.creatorDecisions??{}),
    ...(packet.handoff?.read??[]).map(row=>row.proposal)].filter(value=>typeof value==='string');
  // The standing Inbetween Artist job says to preserve a held duration.
  // A second character and an existing hold do not request a clock.
  const request=/\b(?:frame numbers?|timecodes?|frame counts?|timestamps?|frame[- ]by[- ]frame|frame[- ]accurate|how (?:many frames|long)|fps|exposure sheet|timing chart|(?:in|to|of|per) (?:seconds|minutes|milliseconds|frames)|on (?:ones|twos|threes)|(?:propose|choose|suggest|supply|calculate|specify|recommend|design|set|give|plan|include|estimate|pick)\b[^.!?\n]{0,30}\b(?:timing|frames?|holds?|speed|pace|durations?|lengths?|seconds|minutes|milliseconds))\b/iu;
  if(inputs.some(value=>usesClock(value)||request.test(value)))return 'explicit';
  return inputs.some(value=>/\p{N}/u.test(value))?'named':'words';
}

// A generic compositing review may name a frame. In a shot with no
// clock that request can conflict with the direction to use event cues.
export const eventFields={
  'craft-editor':{
    sequence:'Give a precise action to cut on and what the audience sees immediately after.',
    timing:'Place the trim just before, during or after a supplied movement or sound.',
    alternate:'Give a different cut on a visible action and say how it changes the effect.'
  },
  'craft-film-director':{
    intent:'Name the visible story beat the audience should understand.',
    blocking:'Place the given subject in the scene and describe its movement.',
    choice:'Describe how the camera makes the requested action clear.'
  },
  'craft-compositor':{
    stack:'List layers in order by description, without numbering them. Give one visible alignment cue.',
    delivery:'Describe a visible overlap and the layer to hide while inspecting it at full size.'
  },
  'craft-playable-film-assembly-specialist':{
    entry:'Which visible action signals the return of control? State one pose to preserve.',
    skip:'Name one detail that must match after playback, skip or replay.',
    rejoin:'Describe the visible point where the paths rejoin. Which action must occur only once?'
  }
};

export const paintedCameraJobs=[
  ['animation-layout-artist','Set the action area, horizon and depth order for the shot.'],
  ['background-painter','Plan the painted planes. Cover the edges revealed by movement.'],
  ['cinematographer','Choose the framing, sideways movement and change of focus.'],
  ['compositor','Keep the silhouette legible against each moving plane.'],
  ['playable-film-assembly-specialist','Name the first controllable pose and keep it on both play and skip.']
];

export const finishing={
  'inbetween-artist':[
    ['arc','Breakdown','Name one moving landmark and one intermediate pose along its arc.'],
    ['spacing','Spacing and holds','Specify the spacing change inside the original span. Preserve any fixed exposure and total.'],
    ['contact','Protected contact','Name what stays planted, where and on which existing cue.']
  ],
  'animation-cleanup-artist':[
    ['shape','Protected shape','Choose a fixed registration point and the expressive change to preserve.'],
    ['edge','Line correction','Give the smallest contour correction and one intentional mark to leave.'],
    ['gap','Open edge','Describe a boundary that needs a paint check and what must stay open.']
  ],
  'ink-and-paint-artist':[
    ['fills','Color model','Match a visible region and its line to a supplied color. Mark missing palette choices as proposals.'],
    ['contain','Fill boundary','Protect an opening and state how to keep the color contained.'],
    ['read','Two-ground check','Give a specific fill or alpha edge to check on light and dark backgrounds.']
  ],
  'background-painter':[
    ['planes','Layer split','Name the near, middle and far elements and a shared perspective anchor.'],
    ['margin','Extra coverage','Choose the reveal most likely to expose an unpainted edge. Say what to continue behind it.'],
    ['quiet','Action area','Describe the value or detail behind the moving silhouette and how to protect it.']
  ],
  '2d-effects-animator':[
    ['source','Cause and shape','Name the contact or source and how the first shape changes at the peak.'],
    ['order','Depth order','Place the drawn effect behind or in front of named objects. Protect the main action.'],
    ['clear','Clear cue','Give the moment the last mark clears and what survives a skip or interruption.']
  ],
  'animation-checker':[
    ['clock','Exposure check','Name a protected cue and the adjacent frame or hold to compare. Preserve the counting origin.'],
    ['fault','First discrepancy','Separate observed evidence from a suspected mismatch. Identify the first place to inspect.'],
    ['retake','Retake request','Give the craft owner, smallest correction if confirmed and a replay check.']
  ]
};
