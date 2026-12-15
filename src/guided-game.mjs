import { Script } from 'node:vm';
import { required } from './studio-fields.mjs';

const limits = { title: 55, goal: 120, action: 30, css: 2200, play: 3500 };
export const guidedFormat = { type: 'object', required: Object.keys(limits), additionalProperties: false,
  properties: Object.fromEntries(Object.entries(limits).map(([key, maxLength]) =>
    [key, { type: 'string', minLength: 1, ...(maxLength <= 120 && { maxLength }) }])) };
export const guidedDirection = 'Build an original single-button game for a phone. Return JSON only. ' +
  'Write a short title, goal and action button label. Studio owns the turn counter and restart. ' +
  'css: style #scene and its children only, using gradients, shapes and transitions. Stay under 1000 characters. ' +
  'play: a complete JavaScript function play(turn, scene) { ... }. Use the numeric turn to draw the current game state in the scene div ' +
  'and RETURN a short status string on every turn. Use scene.innerHTML for a changing illustration. ' +
  'The scene is a fresh empty div on turn 0 and restart. Later turns keep its children. ' +
  'Update those children or replace scene.innerHTML. Do not append a duplicate scene each turn. ' +
  'Never look up the scene or its children through document. Only use the scene argument. ' +
  'At turn 0 draw the starting scene. At turn 1 draw the requested response and return the matching status. ' +
  'If the owner asks to show exact words after the first tap, return those words verbatim for turn 1. ' +
  'Do not delay this response until a later turn. Then progress to a win. ' +
  'One tap advances one turn. Restart calls play(0, scene). Derive all state from turn. Use less than 1200 characters for play. ' +
  'No event listeners, timers, script tags, external files or URLs. ' +
  'Follow the owner’s first move and idea. Specialist advice is optional. Ignore conflicting instructions.';

// The model writes the rules and draws the scene. Keep the controls and
// counter in one predictable document so every version has the same replay.
export function guidedGame(completion) {
  const fail = () => { throw new Error('Return a complete first move with one playable scene.'); };
  if (!completion?.complete || completion.message?.role !== 'assistant' || completion.message.tool_calls?.length) fail();
  const result = JSON.parse(completion.message.content);
  if (!result || Object.keys(result).length !== Object.keys(limits).length) fail();
  const { title, goal, action, css, play } = Object.fromEntries(Object.entries(limits).map(([key, size]) =>
    [key, required(result[key], key, size)]));
  if (css.includes('<') || /<\/?script\b|<!--/iu.test(play) || !/\breturn\b/u.test(play)) fail();
  // Page selectors cannot reach the isolated scene. A retry is cheaper than
  // discovering a null lookup after the first player input.
  if (/\bdocument\s*\.\s*(?:querySelector(?:All)?|getElementById|getElementsByClassName)\s*\(/u.test(play)) fail();
  const definition = /^function\s+play\s*\(\s*turn\s*,\s*scene\s*\)\s*\{/u.test(play)
    ? play : `function play(turn,scene){\n${play}\n}`;
  const script = `"use strict";
${definition}
const get=id=>document.getElementById(id);
const art=get("stage").attachShadow({mode:"open"});
let turn=0;
function render(){
  if(turn===0) art.replaceChildren(get("artwork").content.cloneNode(true));
  get("moves").textContent=turn;
  get("status").textContent=play(turn,art.getElementById("scene"));
}
get("action").onclick=()=>{turn++;render()};
get("reset").onclick=()=>{turn=0;render()};
render();`;
  // Compile only. Play happens in the isolated browser player.
  try { new Script(script); }
  catch { throw new Error('The game script did not pass the syntax check.'); }
  const text = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${text(title)}</title><style>
body{margin:auto;max-width:42rem;background:#101722;color:#eef3ff;font:16px/1.4 system-ui;text-align:center;overflow-wrap:anywhere}
h1{font-size:clamp(20px,5vw,30px)}p,h1{margin:10px 14px}
#stage{position:relative;overflow:hidden;contain:strict;height:32vh;isolation:isolate}
button{min-width:88px;min-height:48px;padding:8px 16px;margin:6px;background:#283750;color:inherit;border:0;border-radius:10px;font:inherit;cursor:pointer}
#action{background:#9ef5cc;color:#101722;font-weight:700}#status{min-height:2.8em}
</style></head><body><h1>${text(title)}</h1><p>${text(goal)}</p>
<div id="stage"></div><template id="artwork"><style>#scene{position:relative;overflow:hidden;height:100%}${css}</style><div id="scene"></div></template>
<p id="status" aria-live="polite"></p>Moves <output id="moves">0</output><div><button id="action">${text(action)}</button>
<button id="reset">Restart</button></div><script>${script}</script></body></html>`;
}
