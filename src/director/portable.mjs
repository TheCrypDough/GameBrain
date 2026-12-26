import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {practice,readSequence} from './sequence.mjs';
import {directorContent} from './page.mjs';

const file=name=>readFile(new URL(name,import.meta.url),'utf8').then(s=>s.replaceAll('\r\n','\n'));
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const hash=s=>createHash('sha256').update(s).digest('base64');
const style=`:root {color-scheme:dark;--panel:#1c1e1b;--rule:#3a3c34;--mono:Consolas,monospace;background:#141514;color:#f5f1e7;font:1rem/1.5 system-ui,sans-serif}
* {box-sizing:border-box}
body {margin:0;padding:clamp(.8rem,3vw,2.5rem)}
a {color:#ffd38b;text-underline-offset:.2em}
button,textarea {font:inherit}
button,summary {cursor:pointer}
textarea {background:#131614;color:inherit;padding:.65rem;border:1px solid #67695d}
.action,.quiet {border:1px solid #f3bf67;border-radius:3px;padding:7px 13px;background:#f3bf67;color:#1b170e;font-weight:660}
.quiet {border-color:#67695d;background:transparent;color:inherit}
.action:hover {background:#ffd58f}
.quiet:hover {border-color:#f3bf67;color:#f3bf67}
.muted {color:#bbb9ae}
`;

// Both orders come exclusively from the shipped example. Reopening the
// other order starts a new rehearsal with no page state or server.
export async function offlinePractice(){
  const css=style+await file('desk.css');
  const js=`const choice=location.hash==='#r05'?'r05':'r04';
document.querySelector('main').append(document.getElementById(choice).content.cloneNode(true));
addEventListener('hashchange',()=>location.reload());
${await file('client.mjs')}`;
  const examples=await Promise.all(['r04','r05'].map(async id=>{
    const source=readSequence(await practice(id));
    return `<template id="${id}">${directorContent({source},escape)}</template>`;
  }));
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'sha256-${hash(js)}'; style-src 'sha256-${hash(css)}'">
<title>The Lift · GameBrain timing rehearsal</title><style>${css}</style>
<main><noscript>Open this practice file with JavaScript enabled to rehearse the scene.</noscript></main>
${examples.join('\n')}<script type="module">${js}</script></html>`;
}
