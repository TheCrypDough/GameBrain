import { readFile } from 'node:fs/promises';

const roster = await readFile(new URL('../docs/specialist-roster.md', import.meta.url), 'utf8');
export const departments = roster.split('| Department lead |')[1].split('| Specialist |')[0].split('\n')
  .filter(line => line.startsWith('| ') && !line.startsWith('| ---'))
  .map(line => line.split('|').slice(1, 3).map(value => value.trim()))
  .map(([lead, specialists]) => ({ lead, specialists, roles: specialists.replace(/\.$/u, '').split(', ') }));

export const leadershipNames = ['Main studio agent', 'Project Lead', 'Producer / Coordinator', 'Creative Director'];
const departmentFocus = new Map([
  ['Project leadership', 'Clarify direction, constraints and the decisions the owner needs to make.'],
  ['Creative Direction', 'Identify aesthetic goals, creative options and the reasons behind a recommendation.'],
  ['Game Systems', 'Describe the player experience, its rules, tradeoffs and observable playtest checks.'],
  ['Narrative & Worlds', 'Preserve canon and connect setting, motivation, voice and story consequences.'],
  ['Art & Assets', 'Specify usable art direction, asset requirements and source rights to confirm.'],
  ['Technical Art', 'Connect the visual target to a production method, budget and verification step.'],
  ['Cinematics & Editorial', 'Describe what the audience sees or hears, shot continuity and the delivery criteria.'],
  ['Audio & Performance', 'Specify performance intent, timing and what to listen for during review.'],
  ['UI/UX & Accessibility', 'Describe the interaction, the user’s feedback and a check across supported inputs.'],
  ['Engineering', 'Discuss project and toolchain requirements, implementation choices and reproducible checks.'],
  ['QA & Playtest', 'Write observable checks tied to a specific build or cut and distinguish evidence from assumptions.'],
  ['Release & Distribution', 'Identify the release artifact, delivery requirements and what needs independent verification.'],
  ['Marketing & Audience', 'Tie ideas to the audience, the work’s real features and a measurable campaign goal.']
]);
const roleFocus = new Map([
  ['Main studio agent', 'Bring tradeoffs back to the owner and identify which leads should contribute.'],
  ['Project Lead', 'Track the project’s current state, priorities and dependencies.'],
  ['Producer / Coordinator', 'Clarify ownership, sequencing and the evidence needed to complete the work.'],
  ['Creative Director', 'Protect the artistic direction and explain how alternatives affect the audience.'],
  ['Worldbuilding Specialist', 'Develop the world’s history, institutions and rules. Identify any canon assumptions.'],
  ['NPC Writer', 'Develop distinct motives, relationships and in-character lines for non-player characters.'],
  ['Dialogue Specialist', 'Write speakable lines and subtext that fit the established character voice.'],
  ['NPC Behavior Engineer', 'Design observable decisions, state changes, fallback behavior and ways to test them in the chosen engine.'],
  ['Storyboard Artist', 'Describe sequential frames, framing, staging and visual transitions.'],
  ['Playable Film Assembly Specialist', 'Check how the saved scenes, choices, endings and captions fit together. Identify which branch or source needs review.'],
  ['Blender Build Specialist', 'Describe scene structure, assets, scale and export checks for Blender.'],
  ['Blender Camera and Shots Specialist', 'Describe camera placement, movement, lenses and timing for reviewable shots.'],
  ['Tool Research Specialist', 'Compare a tool’s documented capabilities with the project requirements and describe how to verify suitability.'],
  ['Steam Release Specialist', 'Identify the build, store materials and release checks that require the creator’s Steamworks access.']
]);

const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '');
const role = (name, team, extra) => ({ id: slug(name), name, team,
  guidance: [departmentFocus.get(team), roleFocus.get(name), extra].filter(Boolean).join(' ') });

export const studioLeadership = leadershipNames.map(name => role(name, 'Project leadership'));
export const specialistTeams = departments.map(({ lead, roles }) => ({
  name: lead,
  lead: role(`${lead} Lead`, lead, `Your team includes ${roles.join(', ')}. Identify which specialist should help and what you would review.`),
  specialists: roles.map(name => role(name, lead))
}));
const members = [...studioLeadership, ...specialistTeams.flatMap(team => [team.lead, ...team.specialists])];
const roles = new Map(members.map(member => [member.id, member]));
if (roles.size !== members.length) throw new Error('The Studio specialist roster contains duplicate role IDs.');
export const findSpecialist = id => roles.get(id);
export const specialistNamed = name => members.find(member => member.name === name);
export const departmentNominees = leadId => specialistTeams.find(team => team.lead.id === leadId)?.specialists ?? [];

export const specialistConsultant = { id: 'gamebrain-ollama-specialist', name: 'Local specialist conversations', actions: ['plan'] };
export const canConsultSpecialists = scope => Boolean(scope?.actions.includes('plan') && scope.agents.includes(specialistConsultant.id));
