// A field guide stays in this tab. Read the saved data line as JSON, never
// the surrounding HTML. In particular do not load links, images or scripts.
export const guideLimit = 2 * 1024 * 1024;
const check = ok => { if (!ok) throw new Error('Unreadable field guide'); };

function words(value, limit) {
  check(typeof value === 'string' && value.trim() && value.length <= limit &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value));
  return value.trim();
}

function study(row) {
  const {n, id, pair, moments, tags, length} = row;
  check(Number.isSafeInteger(n) && n > 0 && n <= 99999);
  check(typeof id === 'string' && /^[\w-]{11}$/u.test(id));
  check(typeof length === 'string' && /^(?:\d{1,3}:)?[0-5]?\d:[0-5]\d$/u.test(length));
  const seconds = length.split(':').reduce((t, v) => 60 * t + Number(v), 0);
  check(Array.isArray(pair) && pair.length === 2);
  const names = pair.map(person => {
    check(Array.isArray(person) && person.length === 2);
    const name = words(person[1], 100);
    return name === 'Producer / Coordinator' ? 'Producer' : name;
  });
  check(names[0] !== names[1]);
  check(Array.isArray(tags) && tags.length <= 32);
  check(Array.isArray(moments) && moments.length && moments.length <= 240);
  let last = -1;
  return {
    n, id, names, length, title: words(row.title, 240), channel: words(row.channel, 160),
    technique: words(row.technique, 2400), application: words(row.application, 2400),
    caution: words(row.caution, 2400), draft: words(row.draft, 600),
    tags: tags.map(tag => words(tag, 100)),
    moments: moments.map(point => {
      check(Array.isArray(point) && point.length === 2);
      const [time, note] = point;
      check(Number.isInteger(time) && time > last && time < seconds);
      last = time;
      return [time, words(note, 800)];
    })
  };
}

export function readGuide(text) {
  check(typeof text === 'string' && text.length <= guideLimit && !text.includes('\ufffd'));
  const start = 'const studies=';
  const lines = text.split('\n').filter(line => line.startsWith(start));
  check(lines.length === 1);
  const end = lines[0].lastIndexOf(', themes=');
  check(end > start.length);
  const records = JSON.parse(lines[0].slice(start.length, end));
  check(Array.isArray(records) && records.length && records.length <= 500);
  const studies = records.map(study);
  for (const key of ['n','id']) check(new Set(studies.map(row => row[key])).size === studies.length);
  return studies;
}

const plain = text => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
export function indexStudies(items) {
  const entries = items.map(row => ({
    row, terms: plain([row.title, row.channel, ...row.names, ...row.tags, row.technique,
      row.application, ...row.moments.map(point => point[1])].join(' '))
  }));
  return query => {
    const words = plain(query.trim()).split(/\s+/u);
    return entries.filter(({terms, row}) => words.every(q =>
      /^#\d+$/u.test(q) ? row.n === Number(q.slice(1)) : terms.includes(q))).map(entry => entry.row);
  };
}

// Short, original exercises are available even without a personal library.
function exercise(title, names, topics, technique, application, draft) {
  return {title, names, tags: topics.split(' '), technique, application, draft, moments: []};
}

export const exercises = [
  exercise('Make the first move obvious', ['Gameplay Designer', 'Playability Specialist'], 'game controls onboarding prototype',
    'Watch the first thing a new player tries without telling them the controls.',
    'Hide the hint for one attempt. Mark the first hesitation. Change just the cue, then try again with a new player.',
    'Plan only. Give me one action the player can discover, a visible response and a test without instructions. What would count as a false success?'),
  exercise('Cut on a choice', ['Film Director', 'Narrative Systems Designer'], 'film playable skip writing character continuity',
    'Give control to the player at the last instant when either choice is still possible.',
    'Change what the character wants. Play the entire scene and then skip it. Check that a necessary clue and its later consequence survive both paths.',
    'Plan only. Identify the last image before the choice, the clue to preserve when skipping and one later consequence. Tell me how to test both paths. Keep the ending open for my decision.'),
  exercise('Keep a cartoon gag readable', ['Cartoon Performance Animator', 'Continuity Editor'], 'animation cartoon character series props voice poses',
    'Stage the action in three poses. Let the prop show what changed.',
    'Compare the last wide frame with the reaction. Check the hand, prop and eyeline in silence. Then listen for the right speaker.',
    'Plan only. Propose a setup, a contact pose and a reaction. What must stay fixed across the cut, and which detail should change? Point out one reason to retake it.'),
  exercise('Walk from the street into a room', ['Level Designer', 'Terrain Generation Specialist'], 'game film world location map splats SPZ interior environment Blender Unreal',
    'Test scale and collision on a short path before adding detail to a location.',
    'In Splat camera, draw two walls around a measured doorway. Choose Walk from here, step through and mark the reverse angle. Compare the camera path and flag anything you had to invent.',
    'Plan only. Describe a street-to-room route, one scale reference, a collision check and a camera test. Separate observed facts from assumptions about the interior.'),
  exercise('Compare picture and sound', ['Editor', 'Supervising Sound Editor'], 'film editing timing models comparison',
    'Keep a single starting cut and give each specialist an independent pass.',
    'Compare what the viewer notices first with and without sound. Try the picture from one proposal and the sound timing from the other.',
    'Plan only. For this moment, independently suggest one thing to keep, one timing change and one way to check it. Say what you could not see or hear. I will decide what to combine.'),
  exercise('Test a trailer with the sound off', ['Trailer and Shorts Producer', 'Audience Researcher'], 'launch game film marketing opening hook',
    'Show a clear promise in the first action. Pay it off in the piece you actually have.',
    'Try the choice first, then try its consequence first. Ask a new viewer what they think happens next.',
    'Plan only. Suggest two openings with the same payoff. What does a newcomer need to understand without audio? Give me one neutral question to ask after each.'),
  exercise('Give a reference a job', ['Storyboard Artist', 'Motion Graphics Designer'], 'film storyboard motion graphics style reference',
    'Name what the viewer learns at a cut. Find a fresh way to show it.',
    'Draw an original three-panel board. Replace the middle panel and see whether the same change still reads.',
    'Plan only. Explain the purpose of the cut and propose an original visual transition. How could we test it with a rough board before rendering?'),
  exercise('Try one cut before a batch', ['Editor', 'Launch Producer'], 'social campaign production batch marketing',
    'Set the rule for a series on one representative clip.',
    'Mark the action that must survive. Try the same rule on a different subject before making it a project preference.',
    'Plan only. Describe a pilot edit, one repeatable direction and a case where that direction should change. Wait for my decision before expanding the batch.'),
  exercise('Decide if a tool earns its place', ['Open Source Scout', 'Editor'], 'open source tools research license workflows',
    'Start with the operation that is missing. Compare the new result with one made using the tools at hand.',
    'Use the same five seconds and judge one visible or audible change. Check access, rights and cost separately.',
    'Plan only. Identify a capability gap and one current alternative. What should we check about the source and what would make us keep the current tool? Do not install or run anything.')
];
