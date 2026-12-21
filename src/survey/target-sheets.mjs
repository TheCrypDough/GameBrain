import { license,patterns } from './cards.mjs';

function symbol(index){
  let path='';
  for(const [i,bit] of [...patterns[index]].entries())
    if(bit==='0')path+='M'+(1+i%8)+' '+(1+Math.floor(i/8))+'h1v1h-1z';
  return `<svg viewBox="0 0 10 10" shape-rendering="crispEdges" role="img" aria-label="AprilTag 36h11 number ${index}">
      <rect width="10" height="10" fill="white"/><path d="${path}" fill="black"/>
      <path d="M0 5h.33M9.67 5H10M5 0v.33M5 9.67V10" stroke="black" stroke-width=".024"/>
    </svg>`;
}

const tips=[
  'Set A and B on flat ground. Keep the sheets still. Use the edge ticks to find each centre.',
  'Measure the distance from the centre of A to the centre of B. Write it down in metres.',
  'Place C well off the A–B line on the same level. A, B and C set the floor.',
  'Measure C to D to check a second distance. Keep all four in place until the last shot.'
];

export function sheets(){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Ground markers · GameBrain</title><link rel="stylesheet" href="/gamebrain.css"></head>
    <body class="sv-paper"><header>
      <h1>Ground markers</h1>
      <button type="button" hidden data-print>Print or save PDF</button>
      <script type="module" src="/survey/print.mjs"></script>
      <p>Print all four pages on matte paper, one side only. Turn off browser headers and footers. Use these where you have permission. Leave the white borders intact.</p>
      <p>Use one copy of each. Start with A and B, add C for a floor, then D to test the scale. Photograph each marker clearly from at least three different positions. Step sideways between shots. Keep the whole square in frame.</p>
      <p>In Studio, run <b>Check cameras</b>. Open <b>Compare a measurement</b> or <b>Mark a floor</b> and choose <b>Find printed markers</b>.</p>
      <details><summary>AprilTag credits and licence</summary><pre>${license}</pre></details>
    </header>
    ${patterns.map((_,i)=>`<section>
      <div><strong>${'ABCD'[i]}</strong> <span>GameBrain · AprilTag 36h11 · #${i}</span></div>
      ${symbol(i)}
      <p>${tips[i]}</p>
      <small>Tag design © 2013–2016 The Regents of The University of Michigan</small>
    </section>`).join('')}</body></html>`;
}

export function scanControls(base,capture,ready,marked){
  return `<details data-targets data-url="${base}/reconstruct/${capture}/targets">
    <summary>Find printed markers</summary>
    ${marked?'<p><strong>The Tide Room</strong> · Use #0 and #1 for A and B, 3.3 m apart. Use #2 for C on the floor. To check the scale, compare #2 and #3 against 3 m.</p>':''}
    <div data-target-help><p>Use <a class="sv-link" href="/ground-markers" target="_blank" rel="noopener">these four sheets ↗</a>
      or distinct AprilTags from family 36h11. Keep each one still and visible in at least three matched photos taken from different positions.</p></div>
    ${ready?`<div data-reader><label class="pl-check"><input data-grant type="checkbox">I have permission to check the matched photos on this host.</label>
    <div class="rc-row"><button type="button" data-read disabled>Find markers</button>
      <button data-cancel-read type="button" hidden>Stop</button></div></div><p data-scan-status role="status"></p>
    <div data-options hidden>
      <p>Review each suggested centre in both photos. You can adjust the marks by hand.</p>
      <label>Printed marker<select data-target></select></label>
      <div class="rc-row"><button type="button" data-fill></button><p data-placement role="status"></p></div>
      <p data-target-note></p>
    </div>`:'<p>Run <code>npm run setup:reconstruction</code> on the Studio host and restart it to find markers. You can still mark photos by hand.</p>'}
  </details>`;
}
