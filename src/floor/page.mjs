import { cutaway } from './art.mjs';
import { StudioError } from '../studio-fields.mjs';

const theme = ['sea','sunset','plum','brass','sky','rose'];
const palette = ['Sea glass','Sunset','Plum','Brass','Sky','Rose'];
const types = { game:'Game', film:'Film', content:'Content' };
const pad = n => String(n).padStart(2,'0');
const time = new Intl.DateTimeFormat('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'UTC'});
const url = (level,room) => '/studio/floor?level='+level+(room ? '&amp;room='+encodeURIComponent(room) : '');
const title = r => r.idea ? 'Idea' : types[r.media];
const color = r => theme[(r.number-1)%theme.length];

function summary(r) {
  if (r.alerts.blocker) return 'Blocked';
  if (r.alerts.due || r.alerts['expired-check']) return 'Check due';
  const task = r.tasks[0];
  if (task?.attention || task?.active) return task.status;
  if (r.revision && !r.revision.decision) return 'Review';
  if (task) return task.status;
  if (r.idea) return 'Idea';
  if (r.recent.length) return 'In progress';
  return r.revision?.decision === 'accepted' ? 'Accepted' : r.revision ? 'Changes' : title(r);
}

function thumbnail(r, selected, level, e) {
  const status = summary(r);
  const job = r.tasks[0];
  return `<div class="fl-slot" data-colour="${color(r)}"><a class="fl-room" data-colour="${color(r)}" data-room="${e(r.id)}" href="${url(level,r.id)}#work-${r.number}"
    ${selected?'aria-current="true" ':''}aria-controls="work-${r.number}">
    <span class="fl-brow"><span><span class="sr-only">Room </span>${pad(r.number)}</span>
    <span class="fl-state${(r.alerts.blocker||r.tasks[0]?.attention)?' fl-alert':r.tasks[0]?.active?' fl-moving':''}">${status}</span></span>
    ${cutaway(r)}
    <span class="fl-name">${e(r.title)}</span></a>
    ${job?`<a class="fl-direct" href="/studio/projects/${e(r.id)}/missions/${e(job.mission)}#task-${e(job.id)}"
      aria-label="Open ${e(job.specialist)} task for ${e(r.title)}"><span>${e(job.specialist)}</span> ↗</a>`:''}
  </div>`;
}

function setup(r) {
  return `<details class="fl-arrange" hidden><summary>Customize this room</summary>
    <p>Only the colors and marker position are saved in this browser. Moving the figure never assigns work.</p>
    <fieldset><legend>Lighting</legend><div class="fl-swatches">
      ${theme.map((t,i)=>`<button data-hue="${t}" data-colour="${t}" aria-pressed="${color(r)===t}" aria-label="${palette[i]}"></button>`).join('')}
    </div></fieldset>
    <fieldset><legend>Move your marker</legend><div class="fl-places">
      ${['Window','Center','Desk'].map((p,i)=>`<button data-place="${i}" aria-pressed="${i===1}">${p}</button>`).join('')}
    </div></fieldset>
    <div class="fl-reset"><button data-reset>Restore defaults</button><span role="status"></span></div>
  </details>`;
}

function work(r, base, e) {
  const job = t => `<li><a href="${base}/missions/${e(t.mission)}#task-${e(t.id)}" class="fl-task">
    <span>${e(t.specialist)}<small>${e(t.title)} · Task ${t.position}</small></span>
    <span class="fl-job-status${t.attention?' fl-alert':''}">${e(t.status)}${t.paused && t.status!=='Paused'?'<small>Mission paused</small>':''}</span></a>
    ${t.role?`<a class="fl-role" href="${base}/team/${e(t.role)}" aria-label="Meet ${e(t.specialist)}">Meet ↗</a>`:''}</li>`;
  return `<section class="fl-work">
    <div class="fl-line"><h3>Crew</h3><a href="${base}/missions">All missions</a></div>
    ${r.tasks.length?`<ul>${r.tasks.slice(0,2).map(job).join('')}</ul>
      ${r.tasks.length>2?`<details><summary>${r.more?'More recent tasks':(r.tasks.length-2)+' more '+(r.tasks.length===3?'task':'tasks')}</summary>
        <ul>${r.tasks.slice(2).map(job).join('')}</ul>${r.more?`<a href="${base}/missions">Find earlier work</a>`:''}</details>`:''}`:
      `<p>No tasks yet. Describe one moment in <a href="${base}/canvas">Canvas</a> and ask your team how to test it.</p>`}
  </section>`;
}

function viewing(base, entry, e) {
  const path = base+'/revisions/'+encodeURIComponent(entry.id)+'/preview';
  return `<div class="fl-screen" hidden>
    <video controls playsinline preload="none" data-source="${path}/media" aria-label="Watch ${e(entry.label)} here">
      ${entry.language?`<track data-captions="${path}/captions" kind="captions" srclang="${e(entry.language)}"
        label="${e(entry.caption)}"${entry.burned?'':' default'}>`:''}
    </video>
    <p role="status"></p>
  </div>`;
}

function detail(r, selected, e, capabilities) {
  const base = '/studio/projects/'+encodeURIComponent(r.id);
  const target = base+(r.idea?'/idea':'');
  const preview = (entry,op,label) => entry ? `<a href="${base}/revisions/${e(entry.id)}/${op}" class="fl-preview">
    <b><span aria-hidden="true">▶</span> ${label}</b><span>${e(entry.label)}</span></a>` : '';
  const revisionStatus = r.revision?.decision === 'accepted' ? 'Accepted' : r.revision?.decision ? 'Changes requested' : 'Review';
  return `<article class="fl-info" data-detail="${e(r.id)}" data-colour="${color(r)}" id="work-${r.number}"
      tabindex="-1" aria-labelledby="name-${r.number}"${selected?'':' hidden'}>
    <div class="fl-brow"><span>Room ${pad(r.number)} · ${title(r)}</span>
      <time title="Latest tracked work" datetime="${new Date(r.at).toISOString()}">${time.format(r.at)} UTC</time></div>
    <h2 id="name-${r.number}"><a href="${target}">${e(r.title)} <span aria-hidden="true">↗</span></a></h2>
    <div class="fl-links">${r.idea?`<a href="${target}">Explore idea</a>`:''}<a href="${base}/canvas">Canvas</a>
      <a href="${base}/team">Team</a><a href="${base}/production">Plan</a></div>
    ${capabilities.web?preview(r.play,'play','Play'):r.play?'<p>Browser player unavailable on this host.</p>':''}
    ${r.watch&&capabilities.video?`<div class="fl-watch">
      ${preview(r.watch,'preview','Watch')}<button data-peek aria-expanded="false" hidden>Watch here</button>
    </div>${viewing(base,r.watch,e)}`:r.watch?'<p>Video playback unavailable on this host.</p>':''}
    ${r.revision?`<a class="fl-revision" href="${base}#revision-${e(r.revision.id)}">${revisionStatus} · ${e(r.revision.label)}</a>`:''}
    ${work(r,base,e)}
    <a href="${base}/responsibilities" class="fl-revision">
      Crew responsibilities${r.alerts.blocker?' · Blocked':r.alerts.due||r.alerts['expired-check']?' · Check due':''}</a>
    ${r.recent.length?`<section class="fl-recent"><h3>Return to</h3><div class="fl-links">
      ${r.recent.slice(0,4).map(item=>`<a href="${base}${e(item.path)}">${e(item.label)}</a>`).join('')}</div>
      ${r.recent.length>4?`<details><summary>More saved work</summary><div class="fl-links">
        ${r.recent.slice(4).map(item=>`<a href="${base}${e(item.path)}">${e(item.label)}</a>`).join('')}</div></details>`:''}</section>`:''}
    ${setup(r)}
    <a class="fl-back" href="#rooms">↑ Back to rooms</a>
  </article>`;
}

function levels({level,levels,count}) {
  return `<nav aria-label="Floors" class="fl-levels">
    ${level>1?`<a href="${url(level-1)}" aria-label="Previous floor">←</a>`:''}
    <span>Floor ${pad(level)} / ${pad(levels)}</span>
    ${level<levels?`<a href="${url(level+1)}" aria-label="Next floor">→</a>`:''}
    ${levels>3?`<form method="get" action="/studio/floor"><input type="number" name="level" min="1" max="${levels}" value="${level}" aria-label="Floor number" required><button>Go</button></form>`:''}
    <a href="/studio#studio-project-search">${count} project${count===1?'':'s'}</a>
  </nav>`;
}

export function floorView(view, room, { held, ...capabilities }, e) {
  const { level, rooms, stamp } = view;
  if (room !== null && !rooms.some(r=>r.id===room)) throw new StudioError('Choose a room on this floor.',404);
  const chosen = room ?? rooms.find(r=>r.alerts.blocker||r.tasks[0]?.attention)?.id ?? rooms[0]?.id;
  return `<div class="fl-studio" data-floor="${stamp}" data-level="${level}">
    <div class="fl-head"><h1>Studio floor</h1>
      <div class="fl-tools"><a href="/studio">List view</a><a href="/studio/library">Library</a>
        <a href="/studio#idea-brief" class="fl-new">+ New</a></div></div>
    ${held?'<p class="fl-held">Mission dispatch is held. Earlier deliveries may still finish.</p>':''}
    ${rooms.length?`<div class="fl-live">
      ${levels(view)}
      <div class="fl-refresh"><button data-watch aria-pressed="false" hidden>Watch for changes</button>
        <a data-refresh href="${url(level,chosen)}">Refresh</a></div></div>
      <div class="fl-update" role="status"></div>
      <div class="fl-layout">
        <div class="fl-map"><nav aria-label="Project rooms" id="rooms" tabindex="-1" class="fl-grid">
          ${rooms.map(r=>thumbnail(r,chosen===r.id,level,e)).join('')}
        </nav>
        <p class="fl-hint">Pick a room to see its crew. Select the name below it to go straight to that task.</p></div>
        <div class="fl-rail">
          <span role="status" class="sr-only" data-announcement></span>
          ${rooms.map(r=>detail(r,chosen===r.id,e,capabilities)).join('')}
        </div>
      </div>
      <p class="fl-note">The time covers project creation, briefs, mission deliveries, plans, latest revisions, reviews and saved work under Return to. Refresh to see new work.</p>`:
      `<div class="fl-empty" data-colour="sea">${cutaway({media:'film',number:1})}
        <section><h2>Your first room</h2><p>Start with a scene or a mechanic. Every project gets a room for its crew and private previews.</p>
        <div class="fl-links"><a href="/studio/idea">Start a game</a>
        <a href="/studio/idea/video">Start a film</a><a href="/studio#idea-brief">Explore an idea</a></div></section></div>`}
    </div><script type="module" src="/floor/client.mjs"></script>`;
}
