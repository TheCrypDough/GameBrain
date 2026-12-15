import { createHash } from 'node:crypto';
import { reviewTeam } from './copy-review.mjs';
import { marketingChannels } from './marketing-store.mjs';
import { isPrivateIOSPackage } from './revision-package.mjs';
import { StudioError } from './studio-fields.mjs';
import { retestReleasePath } from './workbench-store.mjs';

const reviewQuestions = {
  game: 'Try the first action from a fresh start. Can a new player tell what changed?',
  film: 'Watch the full cut with sound, then check the captions. Can you follow the turning point both ways?',
  branching: 'Replay each choice from a fresh start. Does the outcome make sense for that path?',
  other: 'Open this version on its target device. What would someone need to know to get started?'
};

// Build this from the selected version on every read. Nothing in this
// briefing grants approval, publishes a version or changes the working pin.
export function createReleaseGuide(db, listingPreview, listingDraft, workbench) {
  const revision = db.prepare(`SELECT v.label, v.build_evidence,
      json_type(b.build, '$.playableFilm') = 'object' AS branching
    FROM revision v
    LEFT JOIN revision_web_build b ON b.revision_id = v.id
    WHERE v.project_id = ? AND v.id = ?`);
  const copy = db.prepare(`SELECT a.id, a.version, a.channel, a.approved_at, t.mission_id, a.source_task_id
    FROM marketing_asset a LEFT JOIN mission_task t ON t.id = a.source_task_id
    WHERE a.project_id = ? AND a.revision_id = ? AND a.retired_at IS NULL
    ORDER BY a.approved_at IS NOT NULL, a.rowid DESC`);
  const previous = db.prepare(`SELECT m.id FROM mission m JOIN mission_task t ON t.mission_id = m.id AND t.position = 1
    WHERE m.project_id = ? AND json_extract(t.input, '$.releaseCheckIn.key') = ?
      AND json_extract(t.input, '$.releaseCheckIn.scopeId') = ? ORDER BY m.rowid DESC LIMIT 1`);
  return (projectId, revisionId, scopeId) => {
    if (!revisionId) return;
    const saved = revision.get(projectId, revisionId);
    if (!saved) return;
    const base = '/studio/projects/' + projectId;
    const target = base + '/revisions/' + revisionId;
    const evidence = base + '#revision-' + revisionId;
    const draft = listingDraft(projectId, revisionId);
    let listing, unavailable = false;
    try {
      listing = listingPreview(projectId, revisionId, draft?.targets ?? []);
    } catch (error) {
      // A destination saved in a private draft can have gone on hold.
      // Keep the conversation usable and direct the creator to the revision.
      if (!(error instanceof StudioError) || !draft?.targets.length) throw error;
      unavailable = true;
      listing = listingPreview(projectId, revisionId, []);
    }
    const check = workbench.releaseCheck(projectId, revisionId);
    const kind = saved.branching ? 'branching' : listing.entry.hasWebBuild ? 'game'
      : listing.entry.destination === 'watch' ? 'film' : listing.entry.media === 'content' ? 'other' : listing.entry.media;
    const assets = copy.all(projectId, revisionId);
    const drafts = assets.filter(asset => !asset.approved_at).length;
    const approved = assets.length - drafts;
    const first = assets[0];
    const campaign = base + '/marketing?revision=' + revisionId;
    const preview = target + '/listing-preview' + (draft ? '?savedDraft=yes' : '');
    const releaseLead = 'Release & Distribution Lead';
    const marketingLead = 'Marketing & Audience Lead';
    const next = (stage, label, href, why, lead = releaseLead) => ({ stage, label, href, why, lead });
    const step = () => {
      if (listing.held) return next('hold', 'Review moderation hold', '/studio/moderation',
        'This version is on hold. Check the reason before planning any release.');
      if (listing.decision === 'changes') return next('changes', 'Read requested changes', evidence,
        'The review calls for changes. Make a separate revision so you can compare the result.', reviewTeam(kind).role);
      if (check && !check.passed) return next('retest', 'Revisit the retest', base + '/workbench/' + check.retestFindingId + '#retests',
        'The latest retest needs attention. Check the finding before relying on an earlier pass.', 'QA & Playtest Lead');
      if (listing.screening && !listing.screening.passed) {
        const query = new URLSearchParams({ revision: revisionId });
        if (listing.screening.findingId) query.set('finding', listing.screening.findingId);
        return next('screening', listing.screening.retest ? 'Repeat film check' : 'Screen the film',
          base + '/workbench/browser-qa?' + query, 'This playable movie still needs a passing screening.', reviewTeam(kind).role);
      }
      if (!listing.decision) return next('review', check ? 'Review retested version' : 'Review this version',
        check ? retestReleasePath(base, check) : evidence,
        (check ? 'One check passed. ' : '') + reviewQuestions[kind], reviewTeam(kind).role);
      if (isPrivateIOSPackage(JSON.parse(saved.build_evidence))) return next('package', 'Check distribution options', evidence,
        'This private iOS archive needs a separate App Store Connect revision for distribution.');
      if (listing.published && !listing.isCurrent) return next('history', 'Check release history', base + '/release-history',
        'This version has publication history. Check the current release and destinations before sharing.');
      if (unavailable) return next('delivery', 'Check saved destinations', evidence,
        'A saved destination is unavailable. Check the release options before updating your listing.');
      if (draft && draft.reviewKey !== listing.reviewKey) return next('listing', 'Recheck saved listing', preview,
        'The listing has changed since you saved it. Check the audience view and destinations before saving again.');
      if (!listing.isCurrent && !listing.canPublish) return next('delivery', 'Check release details', preview,
        'Check the destination and artwork in the private listing before release.');
      if (drafts) return next('copy', 'Review ' + marketingChannels[first.channel].toLowerCase(), base + '/marketing/assets/' + first.id + '/review',
        'Compare this wording with what the audience can actually experience. Approve only what you want in the kit.', marketingLead);
      if (listing.isCurrent) return approved
        ? next('placement', 'Plan a placement', base + '/marketing/launch?copy=' + first.id + '#plan-copy',
          'The listing is current. Choose a destination and check the approved words before sharing.', marketingLead)
        : next('audience', 'Open marketing', campaign + '#launch-team', 'Choose who to reach and what to show them first.', marketingLead);
      return next('listing', draft ? 'Open saved listing' : 'Preview private listing', preview,
        'Review the audience view and delivery options. Publishing is a separate decision.');
    };
    const action = step();
    const key = createHash('sha256').update(JSON.stringify([revisionId, listing.reviewKey, draft?.id, draft?.reviewKey,
      action, check, assets.map(a => [a.id, a.version, a.approved_at])])).digest('hex');
    return { ...action, key, revisionId, revision: saved.label, kind, drafts, approved,
      copyHref: !listing.held && assets.length ? campaign + '#release-copy' : undefined,
      source: !listing.held && first?.mission_id ? base + '/missions/' + first.mission_id + '#task-' + first.source_task_id : undefined,
      missionId: scopeId && previous.get(projectId, key, scopeId)?.id };
  };
}

const exercises = {
  game: [
    ['Try the first action without instructions.', 'A newcomer should be able to explain what changed.'],
    ['Restart and try a different input.', 'A reset can reveal state that carried over from the previous turn.']
  ],
  film: [
    ['Watch once on mute with captions.', 'Check that the audience can still follow the turning point.'],
    ['Listen without watching, then replay with picture.', 'An early sound can reveal the next beat before the picture does.']
  ],
  branching: [
    ['Follow each choice from a fresh start.', 'Check that the result fits the promise of the choice.'],
    ['Replay the decision without acting.', 'A timeout or a stalled scene can change the story for slower readers.']
  ],
  other: [
    ['Open the exact destination on its target device.', 'The saved version and the delivered experience can differ.'],
    ['Try the first step as a newcomer.', 'Look for a missing instruction or an unexpected requirement.']
  ],
  copy: [
    ['Underline the strongest promise in the draft.', 'Look for one action or moment in the work that supports it.'],
    ['Read the invitation without its context.', 'A question can imply an unconfirmed platform, date or reward.']
  ],
  listing: [
    ['Read the listing as a first-time visitor.', 'The first line should explain what someone can play or watch.'],
    ['Check each destination against the reviewed version.', 'A correct preview can still point to an older file.']
  ],
  history: [
    ['Compare the version names and dates.', 'A link to a previous release can send people to different content.'],
    ['Check the release status and target platforms.', 'A withdrawn or held destination may no longer be accessible.']
  ],
  hold: [
    ['Read the hold reason before making edits.', 'Keep the version private and identify the material under review.'],
    ['Review the evidence for this version.', 'Keep the decision with the studio operator.']
  ],
  retest: [
    ['Repeat the original steps on the same version.', 'Use the same conditions to distinguish a repeat failure from a different issue.'],
    ['Compare the expected result with the last attempt.', 'Identify the first point where they differ before changing the work.']
  ]
};

// A text-only team can choose a check and ask a question. It cannot
// invent a verdict, a playable experience or a link to a different build.
export function releaseAdvice(briefing, role, priorHandoff) {
  const { lead, stage, kind } = briefing;
  const main = role === 'Main studio agent';
  if (!main && role !== lead) throw new Error('Use the assigned release specialist.');
  const options = exercises[stage] ?? (['audience', 'placement'].includes(stage) ? exercises.copy
    : ['package', 'delivery'].includes(stage) ? exercises.listing : exercises[kind]);
  const keys = ['first', 'second'];
  const checks = options.map(pair => pair.join(' '));
  const leadChoice = checks.indexOf(priorHandoff);
  if (main && leadChoice === -1) throw new Error('The release specialist must recommend a check first.');
  const packet = { ...briefing, checks: Object.fromEntries(keys.map((key, i) => [key, options[i]])) };
  const properties = { choice: { type: 'string', enum: keys } };
  if (main) properties.question = { type: 'string', minLength: 5, maxLength: 150 };
  return { packet, format: { type: 'object', required: Object.keys(properties), additionalProperties: false, properties },
    guidance: `You are the ${role}. Read releaseBriefing as saved facts. You have no playback or tool access. Choose "first" or "second" for choice. ` +
      (main ? 'Read priorHandoff. Weigh both checks and choose which the creator should do first. Also write one short coaching question in question, ending with ?. Ask what the creator can check for themselves. Avoid assumptions about features, dates, release or approval.'
        : 'Choose the most useful check for this stage. Return only your JSON choice.'),
    read(raw) {
      let answer;
      try { answer = JSON.parse(raw); } catch { /* The runner retries invalid output once. */ }
      const index = keys.indexOf(answer?.choice);
      if (index < 0 || (main && (typeof answer.question !== 'string' || !/^[^?\r\n]{4,149}\?$/u.test(answer.question)
        || /https?:\/\/|www\./iu.test(answer.question)))) throw new Error('Choose first or second and follow the required JSON format.');
      const order = index === leadChoice
        ? `Start with the specialist’s check. Next, ${checks[1 - index][0].toLowerCase()}${checks[1 - index].slice(1)}`
        : `I’d do this first. ${checks[index]} Then try the specialist’s check.`;
      return { status: 'completed', answer: main ? `${order}\n\n${answer.question}` : checks[index],
        data: { releaseChoice: answer.choice } };
    }
  };
}
