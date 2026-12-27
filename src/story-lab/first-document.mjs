import {openingStudy} from './first-page.mjs';

// Construct every new document from the shipped controls, stylesheet
// and runtime. Never snapshot a live page or the previous opening.
export function openingDocument({css,code,signature}){
  if(!/^[a-zA-Z0-9+/]{43}=$/u.test(signature)||/<\/script/iu.test(code)||/<\/style/iu.test(css))
    throw new Error('Use a fresh copy of the installed opening player.');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${signature}'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Try your opening · GameBrain</title>
<style id="gb-skin">${css}</style></head><body>
<main class="sl fm" data-opening-file="">
  <div class="look-brand">GameBrain <span>Offline studio</span></div>
  ${openingStudy(true)}
  <noscript>Turn on JavaScript to rehearse this opening.</noscript>
</main>
<script type="module" id="gb-runtime" data-hash="${signature}">${code}<\/script>
</body></html>`;
}
