import { countedCut } from './skill-checks.mjs';

// A paper timeline. The graphic shows proportions. Use the buttons to visit
// the exact frame, even at a join only one frame from the preceding one.
export function frameStrip(host, values) {
  const { shots, total } = countedCut(values);
  const start = shots[0].first;
  const end = shots.at(-1).out;
  const tag = (name, text) => {
    const node = document.createElement(name);
    if (text) node.textContent = text;
    return node;
  };
  const image = name => document.createElementNS('http://www.w3.org/2000/svg', name);
  const strip = tag('div');
  strip.className = 'frame-strip';
  const bar = image('svg');
  bar.setAttribute('aria-hidden','true');
  bar.setAttribute('width','100%');
  bar.setAttribute('height','24');
  const position = frames => String(Number(frames) / Number(total) * 100) + '%';
  const blocks = shots.map(({first, length}) => {
    const block = image('rect');
    block.setAttribute('x',position(first - start));
    block.setAttribute('width',position(length));
    block.setAttribute('height','24');
    bar.append(block);
    return block;
  });
  const marker = image('line');
  marker.setAttribute('y1','0');
  marker.setAttribute('y2','24');
  bar.append(marker);
  const current = tag('strong');
  const actions = tag('div');
  actions.className = 'frame-buttons';
  let at = start;
  function draw(n) {
    at = n;
    const index = shots.findIndex(s=>n < s.out);
    const shot = shots[index];
    const offset = n - shot.first + 1n;
    current.textContent = 'Frame ' + n + ' · Shot ' + (index+1) + ' · ' + offset + ' of ' + shot.length;
    blocks.forEach((block,i)=>block.classList.toggle('selected',i===index));
    const x = position(n - start);
    marker.setAttribute('x1',x);
    marker.setAttribute('x2',x);
    for (const [button, target] of jumps) {
      const next = target();
      button.setAttribute('aria-disabled', String(next === undefined || next < start || next >= end));
    }
  }
  const jumps = [
    ['Earlier start', ()=>shots.filter(s=>s.first < at).at(-1)?.first],
    ['Back 1 frame', ()=>at-1n],
    ['Next frame', ()=>at+1n],
    ['Next shot', ()=>shots.find(s=>s.first > at)?.first]
  ].map(([label,target])=>{
    const button = tag('button',label);
    button.type = 'button';
    button.addEventListener('click',()=>{
      if(button.getAttribute('aria-disabled')!=='true')draw(target());
    });
    actions.append(button);
    return [button,target];
  });
  strip.append(bar,current,actions);
  host.append(strip);
  draw(shots[0].out-1n);
}
