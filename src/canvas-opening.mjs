// These are examples, never project data. Changing the example changes only
// the invitation and the optional first rehearsal, not the project's medium.
const examples = [
  ['game','Game','A stealth game. Slip past two guards in the moonlit gallery and reach the exit before midnight.','Play a starter level. Change the controls and patrols in the editor.'],
  ['film','Film','A short film. Two couriers meet under a clock in the entry hall at night. Push in as one looks up.','Stage a shot with stand-ins. Try the timing before making the final art.'],
  ['choice','Playable film','A playable film. Two couriers wait in an entry hall at night. Take control to inspect the clock or answer the door.','Start with the shot. Then choose where the player takes over.'],
  ['story','Story','At midnight the courier delivered a letter to herself. The postmark was dated tomorrow.','Try a line that raises a question. Ask the team for two ways to follow it.']
];

function midnight(){
  return `<svg class="lc-midnight" viewBox="0 0 800 172" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="lc-hall" x2="0" y2="1">
      <stop stop-color="#17293c"/><stop offset=".61" stop-color="#3e727b"/><stop offset="1" stop-color="#94c1af"/>
    </linearGradient>
    <linearGradient id="lc-floor"><stop stop-color="#172635"/><stop offset=".49" stop-color="#73a6a2"/><stop offset=".8" stop-color="#142336"/></linearGradient>
    <radialGradient id="lc-lamp"><stop stop-color="#ffb867" stop-opacity=".56"/><stop offset="1" stop-color="#bb5130" stop-opacity="0"/></radialGradient>
    <g id="lc-pillar">
      <path d="M0 0h58v12H0zM5 12h48v6H5zM10 18h38v103H10zM6 121h46v9H6zM0 130h58v7H0z"/>
      <path d="M45 20h3v100h-3zM14 20h4v100h-4zM6 130h46v1H6z" fill="#578895"/>
    </g>
    <g id="lc-wing">
      <path d="M0 0h315q-73 15-73 82h-22Q214 26 155 22 89 25 83 80H0z"/>
      <use href="#lc-pillar" x="201"/><use href="#lc-pillar" x="60"/>
      <path d="M0 0h33v138h92l25 10H0zM152 32v69M128 61h48" stroke="#294351" stroke-width="4"/>
      <circle cx="153" cy="76" r="62" fill="url(#lc-lamp)"/>
      <path d="M153 0v64" stroke="#080f17" stroke-width="2"/>
      <path d="m146 66 7-6 7 6v16l-7 4-7-4Z" fill="#ffd38b" stroke="#392428" stroke-width="3"/>
    </g>
    <g id="lc-tick"><path d="M0-73v8" stroke="#e6f2ce" stroke-width="2"/></g>
  </defs>
  <path fill="url(#lc-hall)" d="M0 0h800v172H0z"/>
  <circle cx="423" cy="54" r="43" fill="#f7ebc8"/>
  <path d="m100 100 80-43 12 12 90-33 23 20 21-12 38 33 14-8 33 29 36-28 14 6 62-49 16 15 19-10 86 50v60H100Z" fill="#659a9c"/>
  <path d="m96 130 33-51 34 8 44-17 70 23 17-15 28 10 22-6 18 10 33-7 40 18 27-9 42-25 45 8 16-13 46 56v26H96z" fill="#386479"/>
  <path d="M245 103h35V78h2l5 25h10V90l8-6 8 6v17h15V87l7-21 6 21v22h14v-6h30v6h62V85l8-19 8 19v13h19V82l6-5 8 5v20h33V71h14v63H245Z" fill="#233d50"/>
  <path d="M248 99h304M270 0v128M532 0v128M301 0v128M499 0v128" stroke="#1c3342" stroke-width="7"/>
  <g transform="translate(400 53)">
    <circle r="81" stroke="#112638" stroke-width="7" fill="none"/><circle r="62" stroke="#214253" stroke-width="2" fill="none"/>
    ${Array.from({length:36},(_,i)=>`<use href="#lc-tick" transform="rotate(${10*i})${i%3?' scale(.96)':''}"/>`).join('')}
    <path d="m-10-54 10 54 4-39M0 0l10 22" stroke="#1a3143" stroke-width="4" fill="none"/><circle r="7" fill="#122331" stroke="#f8d28b"/>
  </g>
  <path d="M0 124h800v50H0z" fill="url(#lc-floor)"/>
  <path d="M0 132h800M0 143h800M0 161h800M375 124l-50 49m98-49 50 49m-135-49-123 49m250-49 125 49" stroke="#28424d"/>
  <g fill="#101e2a"><use href="#lc-wing"/><use href="#lc-wing" transform="translate(800) scale(-1 1)"/></g>
  <path d="M0 0h55l-4 113 71 16v8h27v7h23v6h24v8h20v9h18v6H0zm800 0h-55l4 113-71 16v8h-27v7h-23v6h-24v8h-20v9h-18v6h234Z" fill="#0b131d"/>
  <path d="m375 127-100 28 41 5 60-31 31-4z" fill="#162433" opacity=".8"/>
  <path d="m437 102 5 18-5 5h10l1-20 2 20h10l-5-5 1-14 8 4-5-20-8-6 1-7-5-3-5 3v7l-7 6-5 15z" fill="#142533"/>
  <path d="M362 99l12-25 2-5-5-5-1-9 6-6 8 2 4 8-3 5-4 5 8 7 2 24-5 5-2-16-3 17 3 19 6 4h-13l-5-27-8 24h-10l5-6 1-22-11 8z" fill="#0b1520"/>
  <path d="m384 69-10-2-19-5-14 4-32-8 28 14 19-2 23 5z" fill="#f39750"/>
  <path d="m384 75 5 1 2 21-2-11zM377 50h7l4 9-6-7zM446 86l-4-2-6 6 4-1z" fill="#ffce80"/>
  <path d="m350 90 16-4 4 11-17 5z" fill="#a86236" stroke="#2b2330" stroke-width="2"/>
  <g fill="#f7cd83"><circle cx="300" cy="42" r="1.5"/><circle cx="525" cy="53" r="2"/><circle cx="412" cy="99" r="1.5"/><circle cx="174" cy="115" r="2"/><circle cx="606" cy="42" r="1"/><circle cx="334" cy="26" r="1"/></g>
  </svg>`;
}

const illustration = midnight();

export function openingBrief(base,permissions){
  const first=permissions.filmProject?'film':permissions.prototypes?'game':'story';
  return `<div class="lc-opening" data-opening="${first}">
    ${illustration}
    <div class="lc-opening-copy">
      <h2>Start with a brief</h2>
      <p>One sentence is enough. What should someone feel or do?</p>
      <div class="lc-formats" role="group" aria-label="Explore one idea in different formats">
        ${examples.map(([key,label])=>`<button type="button" data-format="${key}" aria-pressed="${key===first}">${label}</button>`).join('')}
      </div>
      <div aria-live="polite" aria-atomic="true">
        ${examples.map(([key,,line,hint])=>`<div data-example="${key}"${key===first?'':' hidden'}><p>${line}</p><small>${hint}</small></div>`).join('')}
      </div>
      <div class="lc-start-links">
        <button type="button" class="action" data-write>Write my idea</button>
        <button type="button" class="quiet" data-use-example>Edit example</button>
        <a href="${base}#revisions" target="_blank" rel="noopener">Add a revision ↗</a>
      </div>
    </div>
  </div>`;
}
