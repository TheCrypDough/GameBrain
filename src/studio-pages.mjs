import { destinations, mediaTypes } from './studio-store.mjs';

const escapeMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const e = (value) => String(value ?? '').replace(/[&<>"']/g, character => escapeMap[character]);
const projectPath = id => `/studio/projects/${encodeURIComponent(id)}`;
const releasePath = id => `/releases/${encodeURIComponent(id)}`;
const creatorPath = creator => `/creators?name=${encodeURIComponent(creator)}`;

function layout(title, content, section = '') {
  return `<!doctype html>
  <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(title)} · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
  <body><a class="skip" href="#content">Skip to content</a><header class="site-header"><div class="shell header-inner">
  <a class="brand" href="/"><span class="mark" aria-hidden="true">G</span>GameBrain</a>
  <nav aria-label="Main navigation"><a href="/"${section === 'discovery' ? ' aria-current="page"' : ''}>Discover</a>
  <a href="/studio"${section === 'studio' ? ' aria-current="page"' : ''}>Studio</a></nav>
  </div></header><main id="content" class="shell" tabindex="-1">${content}</main></body></html>`;
}

function options(labels, selected) {
  return Object.entries(labels).map(([value, text]) =>
    `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(text)}</option>`
  ).join('');
}

function input(name, label, max, type = 'text') {
  return `<label>${label}<input name="${name}" type="${type}" maxlength="${max}" required></label>`;
}

function area(name, label, max) {
  return `<label>${label}<textarea name="${name}" maxlength="${max}" rows="3" required></textarea></label>`;
}

function releaseRow(entry) {
  return `<li class="release-row"><span class="type">${e(mediaTypes[entry.media])}</span>
    <div><h3><a href="${releasePath(entry.id)}">${e(entry.title)}</a></h3>
    <p class="muted"><a href="${creatorPath(entry.creator)}">${e(entry.creator)}</a> · ${e(entry.revision)}</p></div>
    <a class="open" href="${releasePath(entry.id)}" aria-label="View ${e(entry.title)}">View release <span aria-hidden="true">↗</span></a></li>`;
}

export function catalogPage(entries, { filter = '', search = '', creator = '' } = {}) {
  const title = creator || 'Discover';
  const action = creator ? '/creators' : '/';
  const links = Object.entries({ '': 'All releases', game: 'Games', film: 'Films', content: 'Other content' }).map(([key, label]) => {
    const params = new URLSearchParams();
    if (key) params.set('type', key);
    if (creator) params.set('name', creator);
    if (search) params.set('q', search);
    const suffix = params.size ? `?${params}` : '';
    return `<a href="${action}${e(suffix)}"${filter === key ? ' aria-current="page"' : ''}>${label}</a>`;
  }).join('');
  return layout(title, `
    <div class="hero"><h1>${e(title)}</h1>
      <p>${creator ? 'Published work' : 'Find games to play, films to watch, and new work from independent creators.'}</p>
    </div>
    <section aria-label="Release catalog">
      <div class="catalog-tools"><nav class="tabs" aria-label="Release format">${links}</nav>
        <form class="search" action="${action}" role="search">
          <label class="sr-only" for="catalog-search">Search releases</label>
          <input id="catalog-search" name="q" type="search" placeholder="Search releases" maxlength="120" value="${e(search)}">
          ${filter ? `<input type="hidden" name="type" value="${e(filter)}">` : ''}
          ${creator ? `<input type="hidden" name="name" value="${e(creator)}">` : ''}
          <button class="quiet">Search</button>
        </form></div>
      ${entries.length ? `<ul class="index">${entries.map(releaseRow).join('')}</ul>` : `
        <div class="empty"><h2>${search ? 'No matching releases' : 'No releases here yet'}</h2>
        <p>${search ? 'Try a different search or format.' : 'Published games, films and other work appear here.'}</p></div>`}
    </section>`, 'discovery');
}

export function publicRelease(entry, origin, submitted) {
  const path = releasePath(entry.id);
  return layout(entry.title, `
    <div class="hero"><a class="back" href="/">← Discover</a><h1>${e(entry.title)}</h1>
      <p><a href="${creatorPath(entry.creator)}">${e(entry.creator)}</a> · ${e(mediaTypes[entry.media])} · ${e(entry.revision)}</p>
    </div>
    <div class="detail-grid"><section class="panel"><h2>About this release</h2>
      <p class="prose">${e(entry.description)}</p>
      ${entry.current ? '' : '<p class="muted">This is an earlier release. Find the current release on the creator profile.</p>'}
      <a class="action" href="${e(entry.url)}" rel="noreferrer" target="_blank">${e(destinations[entry.destination])} ↗</a>
    </section>
    <section class="panel"><h2>Share this release</h2>
      <label>Release link<input readonly value="${e(origin + path)}"></label>
      <a class="quiet" href="${path}/export">Download release details</a>
    </section></div>
    <section class="panel feedback"><h2>Send feedback</h2>
      <p class="muted">The creator receives your feedback for ${e(entry.revision)}.</p>
      ${submitted ? '<p class="notice" role="status">Feedback sent.</p>' : ''}
      <form action="${path}/feedback" method="post">${area('note', 'What did you notice?', 1600)}<button class="action">Send feedback</button></form>
    </section>`, 'discovery');
}

export function signInPage(message = '') {
  return layout('Studio sign-in', `
    <div class="hero"><h1>Studio sign-in</h1></div>
    <section class="panel sign-in">
      ${message ? `<p class="error" role="alert">${e(message)}</p>` : ''}
      <p>Use the Studio access key from the terminal where GameBrain is running.</p>
      <form action="/studio/sign-in" method="post">
        <label>Studio access key<input name="key" type="password" maxlength="256" autocomplete="current-password" required></label>
        <button class="action">Open Studio</button>
      </form>
    </section>`, 'studio');
}

function organization(groups) {
  return `<section class="panel" id="organization"><h2>Studio organization</h2>
    <p class="muted">Creative Director and Producer coordinate across department leads.</p>
    <div class="departments">${groups.map(({ lead, specialists }) =>
      `<details><summary>${e(lead)}</summary><p>${e(specialists)}</p></details>`).join('')}</div></section>`;
}

export function studioHome(projects, groups) {
  return layout('Studio', `
    <div class="hero"><h1>Studio</h1><p>Track revisions, review builds and cuts, and publish accepted work.</p>
      <form method="post" action="/studio/sign-out"><button class="quiet">Sign out</button></form>
    </div>
    <div class="detail-grid studio-grid">
      <section><h2>Projects</h2>
      ${projects.length ? `<ul class="index">${projects.map(project => `
        <li class="project-row"><div><h3><a href="${projectPath(project.id)}">${e(project.title)}</a></h3>
        <p class="muted">${e(mediaTypes[project.media])} · ${project.release_id ? 'Listed' : 'Private'}</p></div></li>`).join('')}</ul>` :
        '<p class="empty">Create a project to add a build, cut, or other revision.</p>'}
      </section>
      <section class="panel"><h2>New project</h2>
        <form action="/studio/projects" method="post">${input('title', 'Title', 120)}
        <label>Format<select name="media">${options(mediaTypes, 'game')}</select></label>
        ${input('creator', 'Creator name', 100)}${area('description', 'Public description', 1600)}
        <button class="action">Create project</button></form>
      </section></div>
    ${organization(groups)}`, 'studio');
}

function revisionCard(revision, path) {
  const target = `${path}/revisions/${encodeURIComponent(revision.id)}`;
  const state = revision.current ? 'Current public revision' :
    ({ accepted: 'Accepted', changes: 'Changes requested' }[revision.decision] ?? 'Awaiting review');
  return `<article class="revision panel">
    <header><h3>${e(revision.label)}</h3><span class="type">${e(state)}</span></header>
    <p class="prose">${e(revision.notes)}</p>
    <a rel="noreferrer" target="_blank" href="${e(revision.url)}">Open revision ↗</a>
    ${revision.decision ? `<div class="review"><p class="muted">${e(revision.reviewer)} · ${e(revision.reviewed_at.slice(0, 10))}</p>
      <p class="prose">${e(revision.evidence)}</p></div>` : `
      <details><summary>Record review</summary><form method="post" action="${target}/review">
        ${input('reviewer', 'Reviewer name', 100)}${area('evidence', 'Review evidence', 3000)}
        <label>Decision<select name="decision"><option value="changes">Request changes</option><option value="accepted">Accept revision</option></select></label>
        <button class="quiet">Record review</button></form></details>`}
    ${revision.decision === 'accepted' && !revision.current ?
      `<form method="post" action="${target}/publish"><button class="action">Publish ${e(revision.label)}</button></form>` : ''}
  </article>`;
}

export function projectPage({ project, revisions, listing, feedback }) {
  const path = projectPath(project.id);
  return layout(project.title, `
    <div class="hero"><a class="back" href="/studio">← Studio</a>
      <h1>${e(project.title)}</h1><p>${e(mediaTypes[project.media])} · ${e(project.creator)}</p>
      ${listing ? `<div class="row"><a class="quiet" href="${releasePath(listing.release_id)}">View public release ↗</a>
      <form method="post" action="${path}/withdraw"><input type="hidden" name="releaseId" value="${e(listing.release_id)}">
      <button class="quiet">Withdraw listing</button></form></div>` : ''}
    </div>
    <div class="detail-grid studio-grid"><section><h2>Revisions</h2>
      ${revisions.length ? revisions.map(revision => revisionCard(revision, path)).join('') : '<p class="empty">This project has no revisions yet.</p>'}
    </section><section class="panel"><h2>Add a revision</h2>
      <form method="post" action="${path}/revisions">${input('label', 'Revision label', 80)}
      <label>Destination type<select name="destination">${options(destinations, project.media === 'film' ? 'watch' : 'browser')}</select></label>
      ${input('url', 'Destination URL', 2048, 'url')}${area('notes', 'Revision notes', 2400)}
      <button class="action">Add to review queue</button></form>
    </section></div><section class="panel feedback"><h2>Audience feedback</h2>
      ${feedback.length ? `<ul class="index">${feedback.map(item => `<li class="feedback-row">
        <span class="type">${e(item.label)}</span><p class="prose">${e(item.note)}</p></li>`).join('')}</ul>` :
        '<p class="muted">Feedback on published revisions appears here.</p>'}
    </section>`, 'studio');
}

export function errorPage(message, back = '/') {
  return layout('GameBrain', `<div class="hero"><h1>Couldn’t complete that action</h1>
    <p role="alert">${e(message)}</p><a class="quiet" href="${e(back)}">Go back</a></div>`);
}
