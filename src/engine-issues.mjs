import { providerJson } from './provider-http.mjs';
import { StudioError } from './studio-fields.mjs';
import { researchReference } from './delivery-research.mjs';
import { issueRepository } from './engine-release-reader.mjs';
import { repositoryName } from './tool-search.mjs';

// A public engine tracker or a result this project already saved. Do not
// interpret a form value, issue, model response or redirect as a repository.
export function issueSources(role, tools, projectId) {
  if (!researchReference(role)) return [];
  const choices = [];
  const primary = issueRepository(role.id);
  if (primary) choices.push({ key:'engine', name:primary });
  for (const { id } of tools.recent(projectId).slice(0,3)) {
    const { results, created_at } = tools.get(projectId,id);
    for (const repo of results.slice(0,8)) {
      if (!repositoryName(repo?.name) || !/^[1-9]\d{0,18}$/u.test(repo.id) ||
          choices.some(choice => choice.name.toLowerCase() === repo.name.toLowerCase())) continue;
      const name = repo.name;
      const license = repo.license || 'unknown';
      const date = repo.pushedAt?.slice(0,10) || 'unknown';
      const note = 'https://github.com/' + name + '\nSaved ' + created_at.slice(0,10) +
        ' · last push ' + date + ' · reported license ' + license + '. Check terms and compatibility.';
      choices.push({ key:id + '.' + repo.id, name, note });
    }
  }
  return choices;
}

const positive = n => Number.isSafeInteger(n) && n > 0;
const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/u.test(s) && Number.isFinite(Date.parse(s));
const plain = (s,limit) => typeof s === 'string' ?
  s.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,limit).replace(/[\uD800-\uDBFF]$/u,'') : '';
const api = 'https://api.github.com';

async function get(path, request) {
  try {
    const response = await request(api + path, {
      credentials:'omit', redirect:'error', signal:AbortSignal.timeout(9000),
      headers:{ Accept:'application/vnd.github.text+json', 'X-GitHub-Api-Version':'2026-03-10', 'User-Agent':'GameBrain Studio' }
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([403,429].includes(response.status)) throw new StudioError('GitHub has limited these requests. Try later or paste an excerpt.',429);
      throw new Error();
    }
    return await providerJson(response.body,'GitHub issue',2*1024*1024);
  } catch (error) {
    if (error instanceof StudioError && error.status === 429) throw error;
    throw new StudioError('Cannot read this public issue tracker. Check GitHub directly or paste a public excerpt.',502);
  }
}

function issueHeader(repo, item) {
  if (!positive(item?.number) || item.number > 999999999 || item.pull_request || !['open','closed'].includes(item.state) ||
      !validDate(item.created_at) || !validDate(item.updated_at) || !Number.isSafeInteger(item.comments) || item.comments < 0) return;
  const source = 'https://github.com/' + repo + '/issues/' + item.number;
  if (item.repository_url !== api + '/repos/' + repo || item.html_url !== source) return;
  const title = plain(item.title,170);
  if (!title) return;
  return { source, number:item.number, title, state:item.state, updated:item.updated_at.slice(0,10), comments:item.comments };
}

export async function searchIssues(repo, keywords, request = fetch) {
  const terms = typeof keywords === 'string' && keywords.trim();
  if (!repositoryName(repo) || !terms || terms.length > 86 || !/^[\p{L}\p{N}][\p{L}\p{N} .+#_-]*$/u.test(terms) ||
      /(?:^| )(?:OR|AND|NOT|-\S+)(?: |$)/u.test(terms)) throw new StudioError('Use public keywords without URLs, operators or filters.');
  const query = new URLSearchParams({ q:'repo:' + repo + ' is:issue in:title,body ' + terms, per_page:'6' });
  const data = await get('/search/issues?' + query,request);
  if (!Array.isArray(data?.items)) throw new StudioError('GitHub sent an unreadable list of issues.',502);
  const issues = data.items.slice(0,6).map(item=>issueHeader(repo,item)).filter(Boolean);
  return { issues, partial:data.incomplete_results === true || issues.length !== data.total_count };
}

function excerpt(row, source, report) {
  const text = plain(row.body_text,2400);
  if (!text || !validDate(row.created_at) || !validDate(row.updated_at)) return;
  const role = new Map([['MEMBER','Organization member'], ['OWNER','Repository owner'],
    ['COLLABORATOR','Collaborator'], ['CONTRIBUTOR','Contributor']]).get(row.author_association);
  const kind = report ? 'Issue report' : 'Reply';
  return { label:role ? kind + ' · ' + role : kind, date:row.updated_at.slice(0,10), source, text };
}

export async function readIssue(repo, number, request = fetch) {
  if (!repositoryName(repo) || typeof number !== 'string' || !/^[1-9]\d{0,8}$/u.test(number)) {
    throw new StudioError('Enter a public issue number.');
  }
  const path = '/repos/' + repo + '/issues/' + number;
  const item = await get(path,request);
  const info = issueHeader(repo,item);
  if (!info || String(info.number) !== number) throw new StudioError('Choose an issue from this public tracker.',502);
  const posts = [excerpt(item,info.source,true)];
  if (info.comments) {
    const comments = await get(path + '/comments?per_page=12',request);
    if (!Array.isArray(comments)) throw new StudioError('GitHub sent an unreadable discussion.',502);
    for (const row of comments.slice(0,12)) {
      if (!positive(row?.id) || row.issue_url !== api + path || row.performed_via_github_app ||
          row.html_url !== info.source + '#issuecomment-' + row.id) continue;
      posts.push(excerpt(row,row.html_url,false));
    }
  }
  if (!posts.some(Boolean)) throw new StudioError('This issue has no public text to preview.',502);
  return { ...info, posts:posts.filter(Boolean) };
}
