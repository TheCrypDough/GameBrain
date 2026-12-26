import { StudioError } from '../studio-fields.mjs';
import { e } from '../studio-pages.mjs';

export function readingLink(base, mission) {
  if (!mission.complete || !mission.tasks.at(-1)?.lead_proposal) return '';
  return `<p><a href="${base}/idea/discussion/${mission.id}" download>Download first discussion</a>
    <small>Private HTML with your pitch, the question you sent, full replies and both proposals.
      Check the words before sharing. Anyone with the file can read them.</small></p>`;
}

function quote(task, record) {
  if (record?.author === task.specialist && record.body && task.answer.startsWith(record.body)) {
    if (record.body === task.answer) return {label:'Full reply attached', html:e(task.answer)};
    if (record.excerpt) return {label:'Underlined excerpt attached',
      html:`<u>${e(record.body)}</u>${e(task.answer.slice(record.body.length))}`};
  }
  return {label:'Excerpt record unavailable',html:e(task.answer)};
}

function voice(task, i, records) {
  const {label,html} = quote(task,records.find(row => row.postId === task.id));
  return `<article id="voice-${i}">
    <div class="byline"><h3>${e(task.specialist)}</h3><small>${label}</small></div>
    <p class="words" data-answer dir="auto">${html}</p>
  </article>`;
}

function experiment(option, pick) {
  return `<section data-experiment${pick ? ' data-pick' : ''}>
    <small>${pick ? 'Recommended first' : 'Another way in'}</small>
    <h2 dir="auto">${e(option.title)}</h2>
    <p class="words" dir="auto">${e(option.goal)}</p>
    <h3>Tradeoff</h3><p class="words" dir="auto">${e(option.tradeoff)}</p>
    ${option.tasks.map(item => `<h3>${e(item.specialist)}</h3>
      <p class="words" dir="auto">${e(item.instructions)}</p>`).join('')}
  </section>`;
}

export function firstDiscussionCopy(store, project, id) {
  const idea = store.studioIdea(project);
  if (idea?.intro_mission !== id) throw new StudioError('First discussion not found.',404);
  const meeting = store.missions.details(project,id);
  const lead = meeting.tasks.at(-1);
  const replies = meeting.tasks.slice(0,-1);
  if (!meeting.complete || !lead?.lead_proposal || !replies.length ||
    replies.some(t => t.run_state !== 'completed' || !t.answer || t.lead_proposal))
    throw new StudioError('Wait for the first discussion and both proposals to finish.',409);
  const records = store.missions.openingQuotes(project,id);
  const plan = JSON.parse(lead.lead_proposal);
  const first = plan.recommendation - 1;
  return `<!doctype html><html lang="en"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>First discussion · GameBrain</title>
  <style>${style}</style></head>
  <body><main id="start">
  <header><strong>GameBrain</strong><small>Private copy · Proposals</small></header>
  <h1>First discussion</h1>
  <blockquote dir="auto" class="words">${e(idea.body)}</blockquote>
  <nav><a href="#options">Compare both ideas</a><a href="#voices">Read the replies (${replies.length})</a></nav>
  <article id="options">
    <small>${e(lead.specialist)} · Recommendation</small>
    <p class="reason words" dir="auto">${e(plan.rationale)}</p>
    ${plan.storyAnchor?`<p class="note"><strong>From your pitch · Selected by the Project Lead</strong></p>
      <p class="words" dir="auto">${e(plan.storyAnchor)}</p>`:''}
    ${plan.storyAnchor?`<p class="note">The Creative Director wrote the book lines. The Cinematics &amp; Editorial Lead framed the shots. The Game Systems Lead proposed the controls. Both versions keep their words.</p>`:''}
    <div class="ideas">${experiment(plan.options[first],true)}${experiment(plan.options[1-first],false)}</div>
    <p class="test">Before choosing, name the one thing your audience should notice. Which experiment could show you if they did?</p>
  </article>
  <h2 id="voices">Inside the discussion</h2>
  <h3>Question sent to the leads</h3>
  <p class="words" dir="auto">${e(meeting.goal)}</p>
  <p class="note">These are the full answers. Each label tells you how much of the answer was attached to the Main Studio Agent’s comparison.</p>
  <nav>${replies.map((t,i) => `<a href="#voice-${i}">${e(t.specialist)}</a>`).join('')}</nav>
  ${replies.map((task,i) => voice(task,i,records)).join('')}
  <footer><a href="#start">Back to the pitch ↑</a><span>No story approvals or release decisions in this copy.</span></footer>
  </main></body></html>`;
}

const style = `
:root{color-scheme:light dark;--paper:#fbf8f1;--ink:#212822;--hint:#565d54;--line:#bbb9ac;--spot:#146052;--wash:#e4efe8}
*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--paper);font:1rem/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
main{max-width:58rem;padding:clamp(1.1rem,5vw,3.5rem);margin:auto}
header,footer,nav,.byline{display:flex;align-items:baseline;gap:.3rem 1.4rem;flex-wrap:wrap}
header,footer,.byline{justify-content:space-between}
header{border-bottom:2px solid;padding-bottom:1rem}
header strong{letter-spacing:-.04em;font-size:1.15rem}
small{font:600 .79rem/1.6 system-ui,sans-serif;color:var(--spot);letter-spacing:.04em}
h1,h2,blockquote,.reason,.words[data-answer]{font-family:Georgia,serif;font-weight:400}
h1{font-size:clamp(2.55rem,7vw,4.5rem);line-height:1.08;letter-spacing:-.04em;margin:.6em 0 .36em}
h2{font-size:clamp(1.65rem,4vw,2.25rem);line-height:1.1;margin:.4em 0 .6em;letter-spacing:-.02em}
h3{font-size:.94rem;margin:1.3rem 0 .2rem;color:var(--spot)}
blockquote{margin:0;font-size:clamp(1.24rem,3vw,1.63rem);line-height:1.48;max-width:52ch}
nav{margin:1.4rem 0}a{color:var(--spot);font-size:.95rem;font-weight:600;text-underline-offset:.22em;padding:.5rem 0}
a:focus-visible{outline:2px solid;outline-offset:2px}article,footer{border-top:1px solid var(--line);padding:1.6rem 0}
.words{white-space:pre-wrap}p{margin:.4rem 0 .85rem}
.reason{font-size:1.28rem;margin-bottom:1.8rem}
.ideas{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))}
section{padding:1.3rem;border:1px solid var(--line);border-radius:8px}
[data-pick]{background:var(--wash);border-color:var(--spot)}
.test,.note,footer{color:var(--hint);font-size:.94rem}.test{margin-top:1.1rem}
.note{border-left:3px solid var(--spot);padding:.4rem 0 .4rem 1rem;margin-top:1.5rem;max-width:65ch}
.byline h3{margin:0;color:var(--ink);font-size:1.22rem;letter-spacing:-.02em}
[data-answer]{margin-top:1rem;font-size:1.15rem;line-height:1.6;max-width:68ch}
u{text-decoration-color:var(--spot);text-underline-offset:.21em}
@media screen and (prefers-color-scheme:dark){:root{--paper:#171c19;--ink:#f9f4e9;--hint:#bbbfb6;--line:#47544d;--spot:#a8dfc9;--wash:#20372e}}
@media print{nav,footer a{display:none}main{padding:0}body{font-size:10pt}.ideas{display:block}section{break-inside:avoid;margin-bottom:1rem}
h2,h3,.byline,small{break-after:avoid}#voices{break-before:page}}
`;
