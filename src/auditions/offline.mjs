import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {playerScript} from '../portable-world.mjs';
import {roles} from './rules.mjs';
import {stage} from './page.mjs';

const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export async function tramFile(source){
  const pair={radius:source.radius};
  for(const r of roles){
    const {name,greeting,fallback}=source[r];
    pair[r]={name,greeting,fallback};
  }
  const directory=fileURLToPath(new URL('.',import.meta.url));
  // HTML parsing normalizes newlines before the browser checks the script.
  const code=(await playerScript(directory,['client.mjs','rules.mjs','playback.mjs'],'client.mjs')).replace(/\r\n?/g,'\n');
  const hash=createHash('sha256').update(code).digest('base64');
  const css=(await readFile(new URL('auditions.css',import.meta.url),'utf8')).replace(/\r\n?/g,'\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>The last tram · GameBrain</title>
<style>
*{box-sizing:border-box}
body{background:#121418;color:#f3eade;font:1rem/1.45 system-ui,sans-serif;--muted:#c1c4ce;--rule:#38374a;--mono:monospace;margin:0 auto;padding:0 12px;max-width:760px}
button,select,input{font:inherit;color:inherit;padding:.65rem;border:1px solid var(--rule);border-radius:5px;background:#191927}
button{cursor:pointer;font-weight:600}
.aa[data-auditions] .aa-grid{display:block}
${css}
</style></head><body>
<main class="aa" data-auditions data-config="${escape(JSON.stringify(pair))}">
<p class="aa-label">GameBrain · Offline rehearsal</p>
<h1>The last tram</h1>
<p class="aa-intro">Get within ${pair.radius} metres. Ask for a green light before ringing the bell. Interrupt a line and see what changes.</p>
<div class="aa-grid">${stage(pair,escape)}</div>
</main><script>${code}</script>
</body></html>`;
}
