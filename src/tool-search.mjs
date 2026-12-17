import { providerJson } from './provider-http.mjs';
import { required, StudioError } from './studio-fields.mjs';

export const toolSearchSchema = `
  CREATE TABLE project_tool_search (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    query TEXT NOT NULL,
    results TEXT NOT NULL CHECK(json_valid(results)),
    incomplete INTEGER NOT NULL CHECK(incomplete IN (0, 1)),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX project_tool_history ON project_tool_search(project_id, created_at);
  PRAGMA user_version = 58;
`;

export const automaticToolSearchSchema = `
  CREATE TABLE automatic_tool_search_scope (
    scope_id TEXT PRIMARY KEY REFERENCES execution_scope(id)
  ) STRICT;
  CREATE TABLE brief_tool_search_plan (
    brief_id TEXT PRIMARY KEY REFERENCES project_brief(id),
    mission_id TEXT NOT NULL UNIQUE REFERENCES mission(id)
  ) STRICT;
  PRAGMA user_version = 59;
`;

export const toolQueryLimit = 150;
export const toolQuestionLimit = 900;
export const toolCandidateLimit = 3;
export const toolResearchRoleId = 'tool-research-specialist';
const resultLimit = 8;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9_.-]{1,100}$/u;
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;

export function repositoryName(name) {
  return typeof name === 'string' && namePattern.test(name) && !/\/(?:\.|\.\.)$/u.test(name);
}

export function toolQuery(value) {
  const query = required(value, 'Public search keywords', toolQueryLimit);
  if (/\p{Cc}/u.test(query)) throw new StudioError('Enter one line of public search keywords.');
  return query;
}

function metadataText(value, limit) {
  return typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').trim().slice(0, limit) : '';
}

function normalizeRepositories(data) {
  if (!Array.isArray(data?.items)) throw new StudioError('GitHub sent an unreadable repository result.', 502);
  const results = [];
  const seen = new Set();
  for (const item of data.items.slice(0, resultLimit)) {
    if (item?.private !== false || item.archived || !Number.isSafeInteger(item.id) || item.id < 1 || seen.has(item.id)) continue;
    const name = item.full_name;
    if (!repositoryName(name)) continue;
    seen.add(item.id);
    const spdx = item.license?.spdx_id;
    const pushedAt = item.pushed_at;
    results.push({ id: String(item.id), name, url: `https://github.com/${name}`, description: metadataText(item.description, 300),
      language: metadataText(item.language, 48),
      license: typeof spdx === 'string' && spdx !== 'NOASSERTION' && /^[A-Za-z0-9.+-]{1,60}$/u.test(spdx) ? spdx : '',
      pushedAt: typeof pushedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u.test(pushedAt) && Number.isFinite(Date.parse(pushedAt)) ? pushedAt : null });
  }
  return { results, incomplete: data.incomplete_results === true };
}

export function createGitHubToolSearch({ request = fetch } = {}) {
  return async rawQuery => {
    const query = toolQuery(rawQuery);
    const endpoint = new URL('https://api.github.com/search/repositories');
    endpoint.searchParams.set('q', `${query} archived:false fork:false is:public`);
    endpoint.searchParams.set('per_page', String(resultLimit));
    let response;
    try {
      response = await request(endpoint, { headers: { Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'GameBrain Studio' }, redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch {
      throw new StudioError('GitHub repository search is temporarily unavailable.', 502);
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 429 || response.status === 403) throw new StudioError('GitHub declined this search. Wait before trying again.', 429);
      if (response.status === 422) throw new StudioError('GitHub could not use those search keywords. Try a simpler search.', 400);
      throw new StudioError('GitHub repository search is temporarily unavailable.', 502);
    }
    try { return normalizeRepositories(await providerJson(response.body, 'GitHub', 192 * 1024)); }
    catch { throw new StudioError('GitHub sent an unreadable repository result.', 502); }
  };
}

export function createToolSearchStore(db, write, project) {
  function get(projectId, id) {
    const row = db.prepare('SELECT * FROM project_tool_search WHERE project_id = ? AND id = ?').get(projectId, id);
    if (!row) throw new StudioError('Tool search not found in this project.', 404);
    return { ...row, results: JSON.parse(row.results) };
  }

  function existing(projectId, id, query) {
    if (typeof id !== 'string' || !idPattern.test(id)) throw new StudioError('Open a fresh tool search form before searching.');
    const stored = db.prepare('SELECT project_id, query FROM project_tool_search WHERE id = ?').get(id);
    if (stored && (stored.project_id !== projectId || stored.query !== query)) {
      throw new StudioError('This search form was already submitted. Open a fresh search to use other keywords.', 409);
    }
    return Boolean(stored);
  }

  return {
    get,
    existing,
    recent(projectId) {
      project(projectId);
      return db.prepare('SELECT id, query, created_at FROM project_tool_search WHERE project_id = ? ORDER BY rowid DESC LIMIT 20').all(projectId);
    },
    save(projectId, id, query, search) {
      return write(() => {
        project(projectId);
        if (!existing(projectId, id, query)) db.prepare('INSERT INTO project_tool_search VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, projectId, query, JSON.stringify(search.results), Number(search.incomplete), new Date().toISOString());
        return id;
      });
    },
    select(projectId, id, candidates) {
      const search = get(projectId, id);
      if (candidates.length < 1 || candidates.length > toolCandidateLimit) {
        throw new StudioError(`Choose one to ${toolCandidateLimit} repositories from this search.`);
      }
      const selected = search.results.filter(repo => candidates.includes(repo.id));
      if (selected.length !== candidates.length) throw new StudioError('Choose repositories from this saved project search.', 409);
      return { id, query: search.query, searchedAt: search.created_at, candidates: selected };
    }
  };
}

const evidenceText = { type: 'string', minLength: 1, maxLength: 360 };

export const toolSearchPlanLimit = 3;
const suggestedKeywordsLimit = 96;
const keywordPattern = /^[\p{L}\p{N}][\p{L}\p{N} .+#-]*$/u;

export const toolSearchPlanFormat = { type: 'object', additionalProperties: false, required: ['suggestions'], properties: {
  suggestions: { type: 'array', minItems: 1, maxItems: toolSearchPlanLimit, items: {
    type: 'object', additionalProperties: false, required: ['keywords', 'reason'], properties: {
      keywords: { type: 'string', maxLength: suggestedKeywordsLimit }, reason: evidenceText
    }
  } }
} };

export function toolSearchPlanReport(answer) {
  try {
    const { suggestions } = JSON.parse(answer);
    if (!Array.isArray(suggestions) || suggestions.length < 1 || suggestions.length > toolSearchPlanLimit) throw new Error();
    if (suggestions.length === 1 && suggestions[0]?.keywords === '') {
      return { status: 'completed', data: { toolSearchPlan: [] },
        answer: `No tool search suggested\n\n${required(suggestions[0].reason, 'Reason to skip the search', evidenceText.maxLength)}` };
    }
    const seen = new Set();
    const plan = suggestions.map(suggestion => {
      const keywords = required(suggestion?.keywords, 'Suggested keywords', suggestedKeywordsLimit);
      const normalized = keywords.normalize('NFKC').toLowerCase().replace(/ +/gu, ' ');
      if (!keywordPattern.test(keywords) || seen.has(normalized)) throw new Error();
      seen.add(normalized);
      return { keywords, reason: required(suggestion?.reason, 'Reason for the search', evidenceText.maxLength) };
    });
    return { status: 'completed', data: { toolSearchPlan: plan },
      answer: plan.map(item => `${item.keywords}\n${item.reason}`).join('\n\n') };
  } catch {
    throw new Error('The specialist did not return distinct public keyword suggestions. Try a new tool search plan.');
  }
}

export function toolReviewFormat(research) {
  const numbers = research.candidates.map((_, index) => index + 1);
  return { type: 'object', additionalProperties: false, required: ['recommendation', 'reason', 'checks'], properties: {
    recommendation: { type: 'integer', enum: [0, ...numbers] }, reason: evidenceText,
    checks: { type: 'array', minItems: numbers.length, maxItems: numbers.length, items: {
      type: 'object', additionalProperties: false, required: ['candidate', 'fit', 'verify'], properties: {
        candidate: { type: 'integer', enum: numbers }, fit: evidenceText, verify: evidenceText
      }
    } }
  } };
}

export function toolReviewReport(research, answer) {
  try {
    const { recommendation, reason, checks } = JSON.parse(answer);
    const size = research.candidates.length;
    if (!Number.isInteger(recommendation) || recommendation < 0 || recommendation > size || !Array.isArray(checks) || checks.length !== size) throw new Error();
    const details = new Map();
    for (const { candidate, fit, verify } of checks) {
      if (!Number.isInteger(candidate) || candidate < 1 || candidate > size || details.has(candidate)) throw new Error();
      details.set(candidate, `${required(fit, 'Potential fit', 360)}\n\nCheck before use\n${required(verify, 'Check before use', 360)}`);
    }
    const heading = recommendation ? `Evaluate ${research.candidates[recommendation - 1].name} first` : 'Keep looking for a candidate';
    const sections = research.candidates.map((repo, index) => `${repo.name}\n${repo.url}\n\n${details.get(index + 1)}`);
    return { status: 'completed', answer: [heading, required(reason, 'Recommendation rationale', 360), ...sections].join('\n\n') };
  } catch {
    throw new Error('The tool review did not assess each selected repository. Draft another review to try again.');
  }
}
