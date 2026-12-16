import { engineReference, findSpecialist } from './specialist-roster.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { providerJson } from './provider-http.mjs';

// A public Discourse topic is the only live forum input. Never forward
// arbitrary URLs, project text, private thread cookies or authentication.
export async function publicTopic(role, topic, request = fetch) {
  const forum = engineReference(role)?.forum;
  if (!forum || !/^[1-9][0-9]{0,8}$/u.test(topic ?? '')) throw new StudioError('Use the topic number from this engine’s forum.');
  try {
    const url = forum + 't/' + topic;
    const result = await request(url + '.json', { headers: { Accept: 'application/json', 'User-Agent': 'GameBrain Studio' },
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (!result.ok) {
      await result.body?.cancel();
      throw new Error();
    }
    const data = await providerJson(result.body, 'Forum', 1024 * 1024);
    if (String(data.id) !== topic || !Array.isArray(data.post_stream?.posts)) throw new Error();
    const posts = data.post_stream.posts.slice(0, 20).flatMap(post => {
      const body = post?.raw || post?.cooked;
      if (!Number.isSafeInteger(post?.post_number) || typeof body !== 'string' || post.deleted_at || post.hidden) return [];
      const text = body.replace(/<[^<>]*>/gu, ' ').replace(/\s+/gu, ' ').trim();
      return text ? [url + '/' + post.post_number + '\n' + text.slice(0, 2000)] : [];
    });
    if (!posts.length) throw new Error();
    return posts;
  } catch {
    throw new StudioError('This topic is unavailable. Paste a public excerpt or use a saved thread.', 502);
  }
}

export const researchSources = {
  docs: ['Manual or release notes', 'documentation-researcher', 'Identify the relevant documented behavior and missing version checks.'],
  reddit: ['Reddit', 'reddit-researcher', 'Isolate the reported symptom, environment and any contrary observations.'],
  forum: ['Forum or issue thread', 'forum-researcher', 'Separate a maintainer response from an unverified workaround.'],
  repository: ['Open source project', 'open-source-scout', 'Check the project’s relevance, evidence of compatibility and unresolved dependencies.']
};
export const researchFields = ['requestId', 'scopeId', 'version', 'target', 'problem', ...Object.keys(researchSources)];

// Only a repeatable test can settle compatibility. The reviewer selects
// the weakest source and the next check, never a pass or fail verdict.
const checks = {
  reproduce: 'Record the smallest failing example before making any change. Repeat from a clean start.',
  isolate: 'Repeat the same steps with only the suspected setting changed. Compare the logs and undo the change.',
  version: 'Compare a clean project on the reported version with the target version. Keep platform and inputs fixed.',
  regression: 'Run the original case and a previously working case before and after the proposed fix. Verify rollback.'
};

export function independentReview(study) {
  const select = values => ({ type: 'string', enum: Object.keys(values) });
  return {
    format: { type: 'object', properties: { weakestSource: select(study.sources), nextCheck: select(checks) },
      required: ['weakestSource', 'nextCheck'], additionalProperties: false },
    read(answer) {
      const report = JSON.parse(answer);
      const source = choice(report?.weakestSource, study.sources, 'supplied source');
      const check = choice(report?.nextCheck, checks, 'verification step');
      return { status: 'completed', answer: 'Needs verification · ' + researchSources[source][0] + '\n' +
        checks[check] + '\nTarget · ' + study.engine + ' ' + study.version + ' · ' + study.target +
        (study.sources.repository ? '\nPlugin compatibility remains unverified. Check the version matrix and run a minimal project.' : '') };
    }
  };
}

export function engineStudy(role, fields) {
  if (!engineReference(role)) throw new StudioError('Choose an engine specialist for this research.', 409);
  const sources = {};
  for (const key of Object.keys(researchSources)) {
    if (fields[key]?.trim()) sources[key] = required(fields[key], researchSources[key][0], 800);
  }
  if (!Object.keys(sources).length) throw new StudioError('Include one source with the detail you want checked.');
  return { roleId: role.id, engine: role.name.replace(/ Specialist$/u, ''), version: required(fields.version, 'Version', 60),
    target: required(fields.target, 'Target platform', 100), problem: required(fields.problem, 'Question', 600), sources };
}

export function researchCrew(study) {
  const readers = Object.entries(study.sources).map(([source, excerpt]) => {
    const [label, roleId, instructions] = researchSources[source];
    return { role: findSpecialist(roleId), instructions, sources: { [label]: excerpt }, stage: 'source' };
  });
  return [...readers,
    { role: findSpecialist(study.roleId), stage: 'engine', instructions: 'Compare the source reports against the exact target. Identify conflicts and the smallest check that would resolve them.' },
    { role: findSpecialist('workarounds-and-fixes-specialist'), stage: 'experiment', instructions: 'Turn the engine assessment into one reversible experiment with expected behavior, rollback and a regression test.' },
    { role: findSpecialist('independent-evidence-reviewer'), stage: 'review', instructions: 'Check the proposed experiment against the sources. Identify unsupported claims and what the creator still needs to test.' }
  ];
}
