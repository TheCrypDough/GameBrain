import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { departmentNominees, findSpecialist } from './specialist-roster.mjs';
import { asksForContribution } from './skill-contributions.mjs';
import { assignmentAdvice, matchesRelatedCheck } from './skill-first-check-topics.mjs';

// These seats have a different evidence boundary from conversations. They
// participate in revision and draft review and cannot be added to a creator's crew.
export const councilSkillIds = Object.freeze({
  experience: 'audience-experience-judge',
  evidence: 'production-evidence-judge',
  improvement: 'improvement-council'
});
const seatIds = new Set(Object.values(councilSkillIds));
const planningFields = new Set(['roleId', 'project', 'brief', 'gameDesign', 'reference', 'canvasSource', 'crew',
  'creatorHandoff', 'leadPerspective', 'leadCues', 'delegatedTask', 'playtest']);
export function skillPlanningWork(work) {
  return Boolean(work?.roleId) && Object.keys(work).every(key=>planningFields.has(key));
}
const cache = new Map();
const headings = ['Purpose', 'Prerequisites', 'Instructions', 'Examples', 'Validation', 'Troubleshooting', 'Limitations', 'Handoff'];

// Read only GameBrain's own small, fixed Markdown form. Never discover files
// in a project, user profile or provider folder. No script or link execution.
export function roleSkill(roleId) {
  if (!findSpecialist(roleId) && !seatIds.has(roleId)) return undefined;
  if (cache.has(roleId)) return cache.get(roleId);
  const id = 'gamebrain-' + roleId;
  const text = readFileSync(new URL(`./skills/${id}/SKILL.md`, import.meta.url), 'utf8').replaceAll('\r\n','\n');
  const [intro, ...parts] = text.trimEnd().split('\n\n## ');
  const header = intro.match(/^---\nname: ([a-z0-9-]+)\ndescription: ("[^\n]+")\nmetadata:\n  author: GameBrain\n  version: "(\d+\.\d+\.\d+)"\n  tags: \[gamebrain, [a-z0-9-]+, [a-z0-9-]+\]\n  handoff: ([a-z0-9-]+)\n---\n\n# ([^\n]+)$/u);
  const invalid = () => { throw new Error(`Check the installed GameBrain skill for ${roleId}.`); };
  if (!header || header[1] !== id || parts.length !== headings.length || Buffer.byteLength(text) > 4096) invalid();
  const [, , description, version, peerId, title] = header;
  const sections = parts.map((part, index) => {
    const prefix = headings[index] + '\n\n';
    const value = part.slice(prefix.length);
    if (!part.startsWith(prefix) || !value.trim()) invalid();
    return value;
  });
  const [purpose, inputs, method, examples, validation, recovery, limit, handoff] = sections;
  const [original, related, ...others] = validation.split('\n\n### Related situation\n\n');
  const [check, comparisons, ...extra] = original.split('\n\n### First checks\n\n');
  if (!check || extra.length || others.length || (related !== undefined && !comparisons)) invalid();
  const parseChecks = (scope, choices) => {
    const parts = choices?.match(/^- \*\*([^*\n]+)\*\* ([^\n]+)\n- \*\*([^*\n]+)\*\* ([^\n]+)$/u);
    if (!scope || scope.includes('\n') || !parts || parts[1] === parts[3] || parts[2] === parts[4]) invalid();
    const option = index => Object.freeze({ title: parts[index], test: parts[index + 1] });
    return { scope, options: Object.freeze([option(1), option(3)]) };
  };
  let firstChecks, relatedChecks;
  if (comparisons !== undefined) {
    const [scope, choices, ...rest] = comparisons.split('\n\n');
    if (rest.length) invalid();
    firstChecks = Object.freeze(parseChecks(scope, choices));
  }
  if (related !== undefined) {
    const [scope, instructions, choices, ...rest] = related.split('\n\n');
    const steps = instructions?.match(/^1\. ([^\n]+)\n2\. ([^\n]+)$/u);
    if (!steps || rest.length || scope === firstChecks.scope) invalid();
    relatedChecks = Object.freeze({ ...parseChecks(scope, choices), steps: Object.freeze(steps.slice(1)) });
  }
  const link = examples.match(/^([^\n]+)\n\n\[([^\n\]]+)\]\(references\/practice\.md\)$/u);
  if (!link) invalid();
  const [, example, practiceTitle] = link;
  const match = method.match(/^1\. ([^\n]+)\n2\. ([^\n]+)(?:\n3\. For fixed film and play cues, use this direction instead\. ([^\n]+))?$/u);
  if (!match || (!findSpecialist(peerId) && !seatIds.has(peerId)) || peerId === roleId) invalid();
  const sha256 = createHash('sha256').update(text).digest('hex');
  const pin = Object.freeze({ id, version, sha256 });
  const skill = Object.freeze({ roleId, pin, title, when: JSON.parse(description), purpose, inputs,
    steps: Object.freeze(match.slice(1,3)), fixedCues: match[3], example, practiceTitle, check, firstChecks, relatedChecks, recovery, limit, peerId, handoff });
  cache.set(roleId, skill);
  return skill;
}

// These lessons are for reading. Running a mission never loads practice data.
const lessons = new Map();
export function rolePractice(roleId) {
  const skill = roleSkill(roleId);
  if (!skill) return undefined;
  if (lessons.has(roleId)) return lessons.get(roleId);
  const url = new URL(`./skills/${skill.pin.id}/references/practice.md`, import.meta.url);
  const text = readFileSync(url, 'utf8').replaceAll('\r\n', '\n');
  const parts = text.match(/^# ([^\n]+)\n\n([^\n]+)\n\n1\. ([^\n]+)\n2\. ([^\n]+)\n?$/u);
  if (!parts || parts[1] !== skill.practiceTitle || Buffer.byteLength(text) > 1024) {
    throw new Error(`Check the practice page for ${roleId}.`);
  }
  const lesson = Object.freeze({ title: parts[1], setup: parts[2], steps: Object.freeze(parts.slice(3)) });
  lessons.set(roleId, lesson);
  return lesson;
}

// A creator can give several specialists the same problem. The role's own
// purpose is part of the signed-off guide. Keep examples and other agents'
// methods out of the prompt, including when the specialist is a team lead.
function contribution(skill,question) {
  if (!asksForContribution(question))return '';
  const lead=departmentNominees(skill.roleId).length>0;
  return '\nStay within your role. '+skill.purpose+
    (lead?' Set the priority across your team. Say what evidence would change that decision.':
      ' Give a concrete piece of your own work on this problem. Show the change and how someone could tell whether it worked.')+
    ' Lead with that contribution. Skip the general team plan, job title and introductions. Keep the creator’s requested form and facts.';
}

// No skill was attached to tasks created before this release. Replaying them
// must not retroactively add instructions. New tasks bind the exact edition.
function assignedSkill(pin, roleId) {
  if (pin === undefined) return;
  const skill = roleSkill(roleId);
  if (!skill || !pin || !Object.keys(skill.pin).every(key => skill.pin[key] === pin[key])) {
    throw new Error('The assigned Studio skill changed. Start a new request with the current specialist.');
  }
  return skill;
}

// A standard review has labels and measurements only. Keep the role and
// edition check, but teach an observation the creator can make. Hands-on
// steps can imply that a sound, subject or playable feature actually exists.
const expectation = ' When asked for an expectation, begin with “What”.';
const scriptMethods = new Map([
  ['dialogue-specialist','Keep the speaker’s request intact. Try a different rhythm, contraction or silence.'],
  ['narrative-continuity-specialist','Ask what is directly observed and which inference still needs a source.'],
  ['screenwriter','Find a playable gesture that reinforces the existing action. Keep its direction unchanged.'],
  ['character-development-specialist','Offer one performance adjustment, without assuming backstory or changing a decision.'],
  ['editor','Listen for the beat in the text. Test the breath before or after the words with a table read.'],
  ['film-director','Use framing and emphasis. The author owns the interpretation.'],
  ['storyline-specialist','Propose a question about what an audience may remember later. Keep the future open.']
]);

const reviewMethods = new Map([
  ['editor', 'The picture is unknown. Call it “the change” and leave scene details to the creator. Have them check if the first visible change comes before, on or after the review or edit frame.' + expectation],
  ['sound-effects-designer', 'Use the review or edit frame for playback. Have the creator listen at normal speed and report whether an intended sound is early, on time, late or absent. Keep screen location out of this listening test.' + expectation],
  ['concept-artist', 'Call the intended subject “the focal area”. Its contents and lighting are unknown. If asked for a change, try a slight contrast adjustment on a copy. Compare where the eye lands at this crop and size.'],
  ['store-copywriter', 'Compare the viewer’s interpretation with the intended meaning of the title. Ask which word shaped their expectation. A paraphrase can be accurate. Check with a second viewer before deciding.'],
  ['audience-researcher', 'Ask one neutral, open question in the viewer’s language. Leave the creator’s preference out.']
]);

// A playable cut compares two possible endings to an opening. The
// editor and sound designer have no event or sound to line up here.
const cutMethods = new Map([
  ['editor', 'Compare the two stopping frames in missionGoal by replaying each opening at normal speed. What should a fresh viewer recognize before control passes?'],
  ['sound-effects-designer', 'Respect the stated sound setting for this shot. Choose the test that best isolates the risk at the transition.'],
  ['gameplay-designer', 'Contrast one trial with the five-second timer on and another with the timer off. An automatic selection tells you nothing about intent.'],
  ['narrative-continuity-specialist', 'Speak directly to the viewer. Ask what the viewer risks with A versus B. The viewer has already skipped the movie. Return exactly one question.']
]);

// Concept reviews need an audience-facing exercise for each lead. Applying a
// delivery checklist here can imply a build, incident or asset already exists.
const conceptMethods = new Map([
  ['producer-coordinator','Name the least expensive experiment that could change the next decision. Identify who supplies what to whom.'],
  ['creative-director','Propose two contrasting ways to create the desired feeling. Keep the same story facts and constraints.'],
  ['creative-direction-lead','Define one trait for two crafts to sustain together at the key moment. Describe how a viewer could sense it.'],
  ['game-systems-lead','If there is a player decision, clarify what the player knows before acting and what changes after. Otherwise wait.'],
  ['narrative-worlds-lead','Keep cause and effect believable. Propose something a character might do that reveals what they know.'],
  ['art-assets-lead','Use shape, silhouette or negative space. Describe one adjustment that reads in a small thumbnail.'],
  ['technical-art-lead','Isolate one low-cost rendering change and a way to check readability on a target screen. Avoid assuming a specific engine.'],
  ['environment-simulation-lead','Use spatial relationships between existing scene elements. Preserve the intended landmarks and empty spaces.'],
  ['cinematics-editorial-lead','Choose one framing, hold or cut. Say what should draw the eye immediately before and after it.'],
  ['audio-performance-lead','Honor silence and sound restrictions first. For a silent scene propose a physical performance or defer. Otherwise suggest a listening test.'],
  ['ui-ux-accessibility-lead','Check the intended interaction or information with one sense or input unavailable. Preserve the specified cues and restrictions.'],
  ['engineering-lead','Identify one technical uncertainty worth a small prototype. Wait if the question can be settled through creative direction alone.'],
  ['qa-playtest-lead','Ask a first-time participant one open question without naming the intended answer. Define one response to listen for. No defect list or verdict.'],
  ['release-distribution-lead','If a target platform or format changes the decision, identify one constraint to verify. Otherwise wait for a sample.'],
  ['marketing-audience-lead','Name a likely audience and how to check first impressions without spoiling the idea. No claims about actual reactions.'],
  ['project-lead','Name one disagreement, choose a reversible experiment and identify which specialist should go first. Omit ideas that violate the creator’s limits.'],
  ['main-studio-agent','Keep the creator’s limits identical in both options. Describe different means to the same end. Prefer the smallest observable comparison.']
]);

export function reviewSkillAdvice(pin, roleId, review) {
  const skill = assignedSkill(pin, roleId);
  if (review === 'concept') return skill && conceptMethods.has(roleId) ? ' ' + conceptMethods.get(roleId) : '';
  if (review === 'pitch') return ''; // The three pitch duties are supplied with the assignment.
  if (skill && review === 'script') return ' '+(scriptMethods.get(skill.roleId)??'');
  if (skill && review === 'mix') return ' Keep both pictures fixed. Choose one listening comparison in your craft. Do not predict a winner.';
  const method = skill && (review === 'cut' ? cutMethods : reviewMethods).get(skill.roleId);
  return method ? ' ' + method : '';
}

export function skillAdvice(pin, roleId, detailed = false, fixedCues = false, question = '', craftMethod, scene) {
  const skill = assignedSkill(pin, roleId);
  if (!skill) return '';
  // Keep fictional examples, suggested recipients and third-party manuals out
  // of model context. Only the creator's actual assignments determine routing.
  if (fixedCues && skill.fixedCues) {
    return ' For this paired cue only. ' + skill.fixedCues + ' Follow the creator’s constraints and required fields.';
  }
  // Even a formatted reply that cannot offer a first test should use the
  // relevant craft instructions. Never reuse the unrelated validation step.
  const task = craftMethod ?? assignmentAdvice(roleId, question);
  const related = !task && skill.relatedChecks && matchesRelatedCheck(roleId, question) ? skill.relatedChecks : null;
  const method = task ?? scene?.method ?? (related ?? skill).steps.join(' ');
  if (!detailed) return ' Apply this craft method when relevant. ' + method +
    ' Preserve the assigned scope, evidence limits, response format and creator’s constraints.';
  return '\nAnswer the creator’s exact question. Preserve constraints, roles and counts. Treat a reported bug as a failure. Allow hypothetical questions.' +
    '\nUse the relevant parts of this method. ' + method +
    '\nCheck silently. ' + (task ? '' : (scene?.test ?? related?.scope ?? skill.check) + ' ') + skill.limit +
    '\nIf a form or count is requested, give only that. Otherwise use about 75 words. Follow the owner’s approved guides. Never invent evidence, versions, measurements or citations.' +
    (task ? '' : contribution(skill,question));
}
