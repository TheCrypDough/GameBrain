// A portable comparison contains two approved style keys. Readable text
// and cue geometry are always supplied by the Studio, never by the model.
const buttons = {
  short: ['Turn →','Turn →'],
  invitation: ['Turn when ready','Turn when ready'],
  fresh: ['Press to turn','Press again to turn']
};
const shapes = ['corners','title','border'];
export function comparisonView(html,{picture,prompt},online=false) {
  if (!shapes.includes(picture) || !Object.hasOwn(buttons,prompt)) throw new Error('Unknown cue choices.');
  const [automatic,skipped] = buttons[prompt];
  const view = `<div id="cue-compare" role="group" aria-label="Compare control cues"
      data-automatic="${automatic}" data-skipped="${skipped}">
    <span id="cue-summary" role="status">Editor and Controls Designer</span>
    <div class="cue-views">
    ${[['original','Original'],['picture','Picture'],['prompt','Button'],['both','Both']].map(([id,name])=>
      `<button type="button" data-view="${id}" aria-pressed="${id==='both'}">${name}</button>`).join('')}
    </div>
  </div>`;
  const layer=`<div id="crew-cue" data-shape="${picture}" hidden aria-hidden="true"></div>`;
  const mainButton = '<button id="takeover" type="button" aria-describedby="guide">Watch &amp; play</button>';
  if (!html.includes(mainButton)) throw new Error('Check the Watch & play control.');
  return html.replace(mainButton, '').replace('<div class="actions">',()=>'<div class="actions">'+mainButton)
    .replace('<main>', '<main class="cue-view">')
    .replace('<!-- cue-selector -->',()=>view)
    .replace('<figcaption',()=>layer+'<figcaption')
    .replace('Who calls the turn?', 'When can you move?')
    .replace('Watch Mina turn on the second bell, play from the start or take over when it rings.',
      'Choose Watch &amp; play. Try the picture and button together or one at a time.')
    .replace('Studio exercise</p>','Cue comparison</p>')
    .replace('Animator’s test','Test the handoff')
    .replace('Play twice. Turn right away, then wait past the second bell. Does Mina wait for you?',
      'After the cut, wait. Switch between Original and Both. Can you tell when control returns with the sound off?')
    .replace('</head>',online ? '<link rel="stylesheet" href="/cast/input-look.css"></head>' : '</head>')
    .replace('</body>',online ? '<script type="module" src="/cast/input-look.mjs"></script></body>' : '</body>');
}

export function privateComparison(base,plan,stamp) {
  const { editor,designer,report } = plan;
  return `<div class="look-notes">
    <h2>What helped you take over?</h2>
    <p>Compare the picture with the button unchanged. Then try the button on its own. On your next run, skip early and keep holding. A turn still needs a new press.</p>
    <p>Choose which suggestion to take to Project decisions. You can accept it, reject it or write your own direction.</p>
    <nav aria-label="Review a proposal">
      <a href="${base}/decisions?reply=${editor}">Review the Editor’s cue</a>
      <a href="${base}/decisions?reply=${designer}">Review the Controls Designer’s button</a>
    </nav>
    <a href="${base}/missions/${report}#control-check">Godot input report</a>
  </div>
  <div class="studio">
    <form method="post">
      <input type="hidden" name="comparison" value="${stamp}">
      <button>Download cue comparison</button>
      <small>Offline HTML · Both suggestions and the original · No project text or takes</small>
    </form>
  </div>`;
}
