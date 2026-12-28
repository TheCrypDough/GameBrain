import art from './peer-checks/art.mjs';
import production from './peer-checks/production.mjs';
import audience from './peer-checks/audience.mjs';
import audio from './peer-checks/audio.mjs';
import direction from './peer-checks/direction.mjs';
import engineering from './peer-checks/engineering.mjs';
import engines from './peer-checks/engines.mjs';
import environment from './peer-checks/environment.mjs';
import film from './peer-checks/film.mjs';
import gameplay from './peer-checks/gameplay.mjs';
import experience from './peer-checks/interface.mjs';
import leadership from './peer-checks/leadership.mjs';
import narrative from './peer-checks/narrative.mjs';
import quality from './peer-checks/quality.mjs';
import release from './peer-checks/release.mjs';
import technicalArt from './peer-checks/technical-art.mjs';

// One entry per originating skill. Both ends of the handoff must agree.
const tests = new Map([
  ...art,
  ...production,
  ...audience,
  ...audio,
  ...direction,
  ...engineering,
  ...engines,
  ...environment,
  ...film,
  ...gameplay,
  ...experience,
  ...leadership,
  ...narrative,
  ...quality,
  ...release,
  ...technicalArt
]);

export function reviewTests(sender, receiver) {
  const pair = tests.get(sender);
  if (!pair || pair[0] !== receiver) throw new Error('Check the installed review options for this handoff.');
  return pair[1].map(option => ({ ...option }));
}
