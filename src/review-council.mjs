import { createHash } from 'node:crypto';
import { flightInputs, hasFlightCourse, hasRescue, seaInputs } from './flight-source.mjs';
import { coordinates, rehearseRescue } from './rescue-rehearsal.mjs';
import { rehearseFlight } from './flight-rehearsal.mjs';
import { checkFlightRuntime, checkRescueRuntime, FlightRuntimeMismatch, RescueRuntimeMismatch } from './flight-runtime.mjs';
import { leadProposal, leadProposalFormat } from './lead-review.mjs';
import { verifyCaptions } from './captions.mjs';
import { required, StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

export const reviewCouncilSchema = `
  CREATE TABLE revision_council (
    mission_id TEXT PRIMARY KEY REFERENCES mission(id),
    revision_id TEXT NOT NULL REFERENCES revision(id)
  ) STRICT;
  CREATE INDEX council_revision ON revision_council(revision_id);
  PRAGMA user_version = 16;
`;

export const automaticCouncilSchema = `
  CREATE TABLE automatic_council_scope (
    scope_id TEXT PRIMARY KEY REFERENCES execution_scope(id)
  ) STRICT;
  CREATE TABLE automatic_council_intake (
    revision_id TEXT PRIMARY KEY REFERENCES revision(id),
    scope_id TEXT NOT NULL REFERENCES automatic_council_scope(scope_id),
    mission_id TEXT REFERENCES revision_council(mission_id),
    state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending', 'prepared', 'held', 'external')),
    next_at INTEGER NOT NULL DEFAULT 0,
    message TEXT
  ) STRICT;
  CREATE INDEX automatic_council_pending ON automatic_council_intake(next_at) WHERE state = 'pending';
  CREATE TRIGGER automatic_council_after_revision AFTER INSERT ON revision BEGIN
    INSERT INTO automatic_council_intake (revision_id, scope_id)
      SELECT NEW.id, s.id FROM execution_scope s JOIN automatic_council_scope rule ON rule.scope_id = s.id
      WHERE s.project_id = NEW.project_id AND s.active = 1;
  END;
  PRAGMA user_version = 56;
`;

export const councilSpecialist = { id: 'gamebrain-ollama-council', name: 'Local review council', actions: ['plan'] };
export const canConveneCouncil = scope => Boolean(scope?.actions.includes('plan') && scope.agents.includes(councilSpecialist.id));
export const councilSeats = {
  experience: { name: 'Audience Experience Judge',
    guidance: 'Look closely at audience comprehension, pacing and how the work feels in use.' },
  evidence: { name: 'Production Evidence Judge',
    guidance: 'Look closely at craft consistency, stability, accessibility and what the evidence can actually establish.' },
  improvement: { name: 'Improvement Council',
    guidance: 'Reconcile both judge readings and the version-bound audience notes. Compare the recorded scores. An absent rating is a gap in evidence. Select the criterion that most needs a retest. Offer two distinct scoped improvements. Give each one a testable goal, tradeoff and ordered tasks with the evidence needed to verify the fix on a new revision.' }
};
export const councilRubric = {
  clarity: 'Clarity and controls',
  engagement: 'Enjoyment and immersion',
  craft: 'Craft and consistency',
  stability: 'Stability and performance',
  accessibility: 'Accessibility'
};
export const councilBases = { owner: 'Owner observations', qa: 'Recorded QA checks', none: 'Insufficient evidence' };
export const councilNotesLimit = 2400;

export function hasCouncilEvidence(source) {
  return Boolean(source.media || source.build || source.editorTest ||
    (source.nativeBuild && source.nativeBuild.kind !== 'apple-distribution'));
}

export async function councilPacket(source, observations, { reviewMedia, webBuilds, verifyDesktopPackage, verifyAndroidRelease, automatic = false }) {
  const { version, media, build, nativeBuild, editorTest } = source;
  const notes = automatic ? null : required(observations, 'Playtest or screening observations', councilNotesLimit);
  const artifacts = [];
  let flightSimulation, flightSimulationUnavailable, rescueSimulation, rescueSimulationUnavailable;
  let browser = [];
  let desktopStartup = [];
  let androidStartup = [];
  if (media) {
    if (!reviewMedia) throw new StudioError('The saved video preview is unavailable for this review.', 409);
    await reviewMedia.verify(media);
    artifacts.push({ kind: 'Private video preview', sha256: media.sha256, bytes: media.size, verifiedNow: true });
  }
  if (source.captions) {
    verifyCaptions(source.captions);
    artifacts.push({ kind: 'Caption track', sha256: source.captions.sha256, language: source.captions.language,
      cueCount: source.captions.cues.length, verifiedNow: true });
  }
  if (build) {
    if (!webBuilds) throw new StudioError('The saved web build is unavailable for this review.', 409);
    await webBuilds.verify(build);
    const sha256 = webBuildFingerprint(build);
    artifacts.push({ kind: 'Saved web build manifest', sha256, bytes: build.bytes, verifiedNow: true });
    if (hasRescue(build)) {
      try {
        await checkRescueRuntime(build, webBuilds);
        const { summary } = await rehearseRescue(await seaInputs(build, webBuilds));
        rescueSimulation = { manifestSha256: sha256, ...summary };
      } catch (error) {
        if (!(error instanceof RescueRuntimeMismatch)) throw error;
        rescueSimulationUnavailable = error.message;
      }
    }
    if (hasFlightCourse(build)) {
      try {
        await checkFlightRuntime(build, webBuilds);
        const { summary } = await rehearseFlight(await flightInputs(build, webBuilds));
        flightSimulation = { manifestSha256: sha256, ...summary };
      } catch (error) {
        // An intact older player can still have useful owner observations and recorded QA.
        if (!(error instanceof FlightRuntimeMismatch)) throw error;
        flightSimulationUnavailable = error.message;
      }
    }
    browser = (source.browserTests ?? []).filter(test => test.manifestSha256 === sha256).map(test => ({
      profile: test.profile, outcome: test.outcome, passed: test.passed, total: test.total, browserVersion: test.browserVersion,
      ...(test.cinematicReturn && { returnToPlay: { watch: !test.cinematicReturn.trials[0].problem,
        skip: !test.cinematicReturn.trials[1].problem, criterion: 'A new result appeared after one input. Creative clarity needs human review.' } }),
      verifiedAssertions: test.steps.slice(0, test.passed).filter(step => step.operation.startsWith('expect ')).slice(0, 4),
      ...(test.errors.length && { browserError: test.errors[0] }),
      ...(test.firstFailed && { firstFailed: test.firstFailed })
    }));
  }
  if (nativeBuild?.kind === 'apple-distribution') {
    artifacts.push({ kind: 'Recorded iOS upload in App Store Connect', version: nativeBuild.version,
      buildNumber: nativeBuild.buildNumber, platform: 'ios', verifiedNow: false,
      ...(nativeBuild.ipa && { sha256: nativeBuild.ipa.sha256, bytes: nativeBuild.ipa.size }) });
  } else if (nativeBuild?.kind === 'android-apk' || nativeBuild?.kind === 'android-bundle') {
    if (!verifyAndroidRelease) throw new StudioError('The saved Android release is unavailable for this review.', 409);
    await verifyAndroidRelease(nativeBuild);
    const { size, sha256 } = nativeBuild.apk ?? nativeBuild.bundle;
    artifacts.push({ kind: nativeBuild.apk ? 'Signed Android release APK' : 'Signed Android App Bundle',
      platform: 'android', bytes: size, sha256, verifiedNow: true });
    androidStartup = (source.androidTests ?? []).map(({ missionId, device, outcome, reason, splitCount }) =>
      ({ missionId, api: device.api, abi: device.abi, outcome, ...(reason && { reason }), ...(splitCount && { splitCount }) }));
  } else if (nativeBuild) {
    const iosPackage = nativeBuild.iosSimulator || nativeBuild.iosArchive;
    if (iosPackage || source.desktopTests?.length) await verifyDesktopPackage(nativeBuild);
    if (source.desktopTests?.length) {
      desktopStartup = source.desktopTests.map(({ missionId, taskId, platform, architecture, worker, launcher, profile,
        runtime, marker, observed, exitCode, outcome, reason, packageSha256 }) =>
        ({ missionId, taskId, platform, architecture, ...(worker && { worker }), launcher, profile, ...(runtime && { runtime }), marker, observed, exitCode,
          outcome, ...(reason && { reason }), packageSha256 }));
    }
    artifacts.push({ kind: nativeBuild.iosArchive ? 'Unsigned iOS device archive' :
      nativeBuild.kind === 'portable-engine' ? 'Recorded portable engine evidence' : 'Recorded native build manifest',
      engine: nativeBuild.engine, version: nativeBuild.version,
      platform: nativeBuild.platform, sha256: createHash('sha256').update(JSON.stringify(nativeBuild.artifacts)).digest('hex'),
      verifiedNow: desktopStartup.length > 0 || Boolean(iosPackage) });
  }
  if (!artifacts.length) artifacts.push({ kind: 'External revision destination', verifiedNow: false });
  return {
    revision: { id: version.id, label: version.label, media: version.media },
    observations: notes,
    ...(automatic && { revisionNotes: source.revisionNotes }),
    artifacts,
    // A rule simulation can guide the next playtest but never unlocks a stability rating.
    ...(flightSimulation && { flightSimulation }),
    ...(flightSimulationUnavailable && { flightSimulationUnavailable }),
    ...(rescueSimulation && { rescueSimulation }),
    ...(rescueSimulationUnavailable && { rescueSimulationUnavailable }),
    findings: source.findings,
    ...(source.comparisons?.length && { creatorComparisons: source.comparisons }),
    qa: {
      ...((nativeBuild?.smoke?.passed || nativeBuild?.godotRelease?.smoke?.passed) && { smokePassed: true }),
      ...(nativeBuild?.boot?.passed && nativeBuild.boot.headless && { packagedHeadlessBootPassed: true }),
      ...(nativeBuild?.boot?.passed && nativeBuild.boot.target === 'android-emulator'
        && { androidEmulatorBoot: { api: nativeBuild.boot.api, abi: nativeBuild.boot.abi } }),
      ...(nativeBuild?.iosSimulator?.startup?.passed && { iosSimulatorStartup: {
        bundleId: nativeBuild.iosSimulator.bundleId, architecture: nativeBuild.iosSimulator.architecture,
        iosVersion: nativeBuild.iosSimulator.runtime.version, device: nativeBuild.iosSimulator.device.name } }),
      ...(nativeBuild?.iosSimulator?.playtest && { iosSimulatorPlaytest: nativeBuild.iosSimulator.playtest }),
      ...(browser.length && { browser }),
      ...(desktopStartup.length && { desktopStartup }),
      ...(androidStartup.length && { androidStartup }),
      ...(editorTest && { editor: { engine: editorTest.engine, version: editorTest.version, suite: editorTest.suite,
        passed: editorTest.passed, warnings: editorTest.warnings } })
    }
  };
}

function allowedAssessments(packet, criterion) {
  const bases = [];
  if (packet.observations) bases.push('owner');
  if (criterion === 'stability' && Object.keys(packet.qa).length) bases.push('qa');
  return new Map([['unrated', { score: 0, basis: 'none' }], ...bases.flatMap(basis =>
    [1, 2, 3, 4, 5].map(score => [`${basis}-${score}`, { score, basis }]))]);
}

const object = properties => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });

// For a simulation alone, give the council two controlled experiments. Studio supplies the
// independent variables. The model picks the priority, planning owners, measures and tradeoffs.
export function simulationReview(council) {
  const flight = council?.packet?.flightSimulation;
  const rescue = council?.packet?.rescueSimulation;
  const evidence = flight ?? rescue;
  if (!evidence || council.packet.observations || Object.keys(council.packet.qa).length ||
      council.packet.findings?.length || council.packet.creatorComparisons?.length || council.audienceNotes?.length) return;
  if (council.seat !== 'improvement') {
    const angle = council.seat === 'experience' ? (rescue ? rescue.moored
      ? 'Ask how players found a clear channel and slowed alongside a moored raft.' : 'Ask when a player understood how to brake and hold alongside a drifting raft.'
      : 'Ask about decisions at a particular beacon, including single-key steering.')
      : 'Ask for repeatable checks with a stopwatch and recorded inputs for each weather take.';
    return { nextTest: `Only simulated runs were measured. ${evidence.focus} Ask a short human playtest question for each unrated observation. ${angle} Never report absence of issues.` };
  }
  const planners = council.assignments.filter(assignment => assignment.actions.includes('plan'));
  if (!planners.length) return;
  const other = flight?.options.find(option => option.pace === flight.suggestedPace && option.pace !== flight.pace)
    ?? flight?.options.filter(option => option.pace !== flight.pace)
      .sort((a, b) => Math.abs(a.seconds - flight.seconds) - Math.abs(b.seconds - flight.seconds))[0];
  const move = rescue?.move;
  const variable = move ? 'approach' : rescue ? 'radius' : 'timing';
  const first = move ? `Compare crew ${move.crew} at ${coordinates(move.from)} and ${coordinates(move.to)}`
    : rescue ? `Compare ${rescue.rules.pickupRadius} m and ${rescue.radius} m pickup circles using single-key steering`
    : `Compare ${flight.seconds} s with ${other.seconds} s using single-key steering`;
  const steering = rescue ? `Compare single-key and combined steering at a ${rescue.rules.pickupRadius} m pickup radius`
    : `Compare single-key and eight-direction steering at ${flight.seconds} s`;
  const measures = rescue ? ['finish rate', 'time to each pickup', 'missed passes', 'fast entries']
    : ['finish rate', 'time to each beacon', 'missed beacons', 'remaining time at finish'];
  const experiment = object({
    assignment: { type: 'integer', enum: planners.map(item => item.number) },
    measure: { type: 'string', enum: measures },
    tradeoff: { type: 'string', minLength: 1, maxLength: 200 }
  });
  return {
    variable,
    nextTest: `${evidence.focus} Plan two human playtests. 1. ${first}. 2. ${steering}. Recommend one and explain why in a short sentence. Select one planner, a measure and a tradeoff for each test. No performance or human evidence is available.`,
    format: object({ recommendation: { type: 'integer', enum: [1, 2] }, rationale: { type: 'string', minLength: 1, maxLength: 200 },
      [variable]: experiment, steering: experiment }),
    proposal(answer) {
      let result;
      try { result = JSON.parse(answer); } catch { /* Check the response shape below. */ }
      const options = [first, steering].map((title, i) => {
        const plan = i === 0 ? result?.[variable] : result?.steering;
        if (!measures.includes(plan?.measure)) throw new Error('Choose a supported playtest measure.');
        const weather = evidence.results.some(run => run.take === 'Alternate') ? 'each weather take separately' : 'the main weather take';
        const fixed = rescue ? ` Keep the ${rescue.rules.pickupSpeed} m/s limit and ${rescue.rules.alongsideSeconds} s hold.` : '';
        const route = move && !i ? `Keep other crews, steering and the ${rescue.rules.pickupRadius} m radius fixed.` : 'Keep the route fixed.';
        return { title, goal: `${title}. Measure ${plan.measure} with human players in both conditions.`,
          tradeoff: plan.tradeoff, tasks: [{ action: 'plan', assignment: plan.assignment,
            instructions: `Plan a human playtest for ${weather}. ${title}. ${route}${fixed} Set a pass threshold first. Record ${plan.measure} in both runs.` }] };
      });
      return leadProposal(planners, JSON.stringify({ recommendation: result.recommendation, rationale: result.rationale, options }), 'Improvement Council');
    }
  };
}

// Only the saved, validated ratings can establish a score difference.
// A free-text observation can quote a score or disagree with a peer.
export function councilScorePairs(packet, readings) {
  if (!Array.isArray(readings) || readings.length!==2 ||
      readings[0]?.seat!=='experience' || readings[1]?.seat!=='evidence') return;
  const pairs={};
  for (const key of Object.keys(councilRubric)) {
    const allowed=allowedAssessments(packet,key);
    const scores=[];
    for (const {ratings} of readings) {
      const value=ratings?.[key];
      if (typeof value?.basis !== 'string' || !Number.isInteger(value.score)) return;
      const name=value.basis==='none'?'unrated':value.basis+'-'+value.score;
      const match=allowed.get(name);
      if (!match || match.score!==value.score || match.basis!==value.basis) return;
      scores.push(match.score || null);
    }
    const [experience,evidence]=scores;
    const relation=experience===null && evidence===null?'unrated':
      experience===null || evidence===null?'single':experience===evidence?'equal':'different';
    pairs[key]={experience,evidence,relation};
  }
  return pairs;
}

export function councilScoreLine(key, pair) {
  const label=councilRubric[key];
  const {experience,evidence,relation}=pair;
  if (relation==='unrated') return label+' received no score from either judge.';
  if (relation==='single') return `${label} received ${experience || evidence}/5 from the ${experience?'audience':'production'} judge. The other judge left it unrated.`;
  if (relation==='equal') return `Both judges gave ${label} ${experience}/5.`;
  return `The scores for ${label} differ. The audience judge gave ${experience}/5 and the production judge gave ${evidence}/5.`;
}

const councilRetest = {
  clarity:'Can someone new follow the intended action without a hint?',
  engagement:'When does a fresh audience member want to continue, pause or leave?',
  craft:'Where, if anywhere, does the intended effect break between two moments?',
  stability:'Can another tester repeat the result on the same build and target?',
  accessibility:'Can someone using another input or sensory channel follow the same action?'
};

// The model owns the priority, both options and their tradeoffs. Studio
// supplies the fact about the selected score and its follow-up question.
export function councilChoice(assignments,pairs) {
  const plan=leadProposalFormat(assignments);
  const format=object({recommendation:plan.properties.recommendation,
    focus:{type:'string',enum:Object.keys(councilRubric)},options:plan.properties.options});
  return {
    format,
    proposal(answer) {
      let result;
      try {result=JSON.parse(answer);} catch { /* Report an invalid proposal below. */ }
      const key=result?.focus;
      if (typeof key!=='string' || !Object.hasOwn(councilRubric,key) || Object.hasOwn(result,'rationale'))
        throw new Error('Choose a review criterion for these mission options. Start a new council review.');
      const rationale=councilScoreLine(key,pairs[key])+' '+councilRetest[key];
      return leadProposal(assignments,JSON.stringify({...result,rationale}),councilSeats.improvement.name);
    }
  };
}

export function judgmentFormat(packet) {
  return object(Object.fromEntries(Object.entries(councilRubric).map(([key, label]) => [key, object({
    assessment: { description: label, type: 'string', enum: [...allowedAssessments(packet, key).keys()] },
    observation: { type: 'string', minLength: 1, maxLength: 260 }
  })])));
}

export function judgment(packet, answer) {
  try {
    const reply = JSON.parse(answer);
    const ratings = Object.fromEntries(Object.keys(councilRubric).map(key => {
      const { assessment, observation } = reply[key];
      const rating = allowedAssessments(packet, key).get(assessment);
      if (!rating) throw new Error();
      return [key, { ...rating, observation: required(observation, 'Judgment observation', 260) }];
    }));
    const heading = Object.entries(ratings).map(([key, rating]) =>
      `${councilRubric[key]} · ${rating.score ? `${rating.score}/5` : 'Unrated'}\n${rating.observation}`).join('\n\n');
    return { status: 'completed', answer: heading, data: { councilJudgment: ratings } };
  } catch {
    throw new Error('The judge returned invalid ratings or cited unavailable evidence. Start a new council review to try again.');
  }
}
