import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { offlineTeam } from './team-directory.mjs';
import { offlineOrders } from './crew-order-page.mjs';
import { e } from './studio-pages.mjs';

// The download contains the shipped roster and its editor only. Keep
// project requests, briefs and permission handling out of the bundle.
const modules = new Set(['team-builder.mjs', 'crew-situations.mjs', 'crew-search.mjs', 'crew-file.mjs', 'crew-walk.mjs', 'crew-jobs.mjs',
  'crew-order.mjs','workspace/order-file.mjs']);
const read = async path => (await readFile(new URL(path,import.meta.url),'utf8')).replaceAll('\r\n','\n');
const digest = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";

async function plannerScript() {
  const { rollup } = await import('@rollup/wasm-node');
  const bundle = await rollup({
    input: 'planner',
    plugins: [{
      name: 'roster',
      resolveId(source) {
        if (source === 'planner') return source;
        const id = source.replace(/^\.\//u,'');
        if (!modules.has(id)) throw new Error('Unexpected crew planner module.');
        return id;
      },
      load(id) {
        return id === 'planner'
          ? `import { buildTeam } from './team-builder.mjs';
             import { planOrders } from './crew-order.mjs';
             buildTeam(document.getElementById('team-groups'),{orders:planOrders});`
          : read(id);
      }
    }]
  });
  try {
    const {output} = await bundle.generate({format:'iife',indent:false,compact:true});
    if (output.length !== 1 || output[0].type !== 'chunk') throw new Error('The crew planner needs one local script.');
    // Keep the full script-free roster. Compact only the bundled editor,
    // without changing property names shared with the HTML or the JSON.
    const {minify}=await import('terser');
    const {code}=await minify(output[0].code,{ecma:2022,compress:{passes:2},
      format:{comments:false,inline_script:true}});
    if(!code||/<\/script/iu.test(code))throw Error('Check the inline planner script.');
    return code;
  } finally {
    await bundle.close();
  }
}

async function render() {
  const [reset, team, script] = await Promise.all([read('crew-planner.css'),read('team-room.css'),plannerScript()]);
  // Keep every lesson readable without a script. In this static directory
  // omit only HTML end tags closed implicitly by the next block or parent.
  const directory = offlineTeam(e,offlineOrders())
    .replace(/>\s*\n\s*</gu,'><')
    .replace(/<\/dt>(?=<dd>)|<\/dd>(?=<dt>|<\/dl>)/gu,'')
    .replace(/<\/li>(?=<li\b|<\/ul>|<\/ol>)/gu,'')
    .replace(/<\/option>(?=<option\b|<optgroup\b|<\/optgroup>|<\/select>)/gu,'')
    .replace(/<\/p>(?=<(?:details|dl|ol|ul|div)\b|<\/(?:div|details)>)/gu,'');
  const style = (reset + '\n' + team).replace(/\s*([{};])\s*/gu,'$1').replaceAll(';}','}');
  const policy = `default-src 'none'; style-src ${digest(style)}; script-src ${digest(script)}; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Crew planner · GameBrain</title>
<style>${style}</style>
</head>
<body>
<main>${directory}</main>
<script>${script}</script>
</body></html>`;
}

let planner;
export function crewPlanner() {
  planner ??= render().catch(error => { planner = undefined; throw error; });
  return planner;
}
