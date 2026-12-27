import {validPlaces} from './place-rules.mjs';

const dialog = document.querySelector('.place-picture');
const placements = dialog.querySelector('[role=group]');
const controls = [...placements.children];
const surface = dialog.querySelector('.place-surface');
const markers = surface.querySelectorAll('span');
const canvas = surface.querySelector('canvas');
const image = canvas.getContext('2d');
const apply = dialog.querySelector('[data-apply]');
const remove = dialog.querySelector('[data-remove]');
const status = dialog.querySelector('[role=status]');
const message = dialog.querySelector('[data-separation]');
const clamp = n => Math.max(10,Math.min(90,Math.round(n)));
const review = apply.dataset.review;
const encode = points => 'm'+points.flat().join('-');
let selected, draft;
let kept = dialog.dataset.points && JSON.parse(dialog.dataset.points);

function paint() {
  controls.forEach((button,i)=>{
    const [x,y] = draft[i];
    button.setAttribute('aria-pressed',String(i===selected));
    markers[i].toggleAttribute('data-active',i===selected);
    markers[i].style.left = x+'%';
    markers[i].style.top = y+'%';
  });
  const [x,y] = draft[selected];
  status.textContent = (selected?'B':'A')+' · '+x+'% from left, '+y+'% from top';
  const ready = validPlaces(draft);
  if (review) {
    apply.setAttribute('aria-disabled',String(!ready));
    if (ready) {
      const url = new URL(review,location.href);
      url.searchParams.set('spots',encode(draft));
      apply.href = url;
    } else apply.removeAttribute('href');
  } else apply.disabled = !ready;
  message.textContent = !ready ? 'Move the marks at least 30% of the picture width or height apart.' : '';
}

for (const [i,button] of controls.entries()) {
  button.addEventListener('click',()=>{ selected = i; paint(); });
  button.addEventListener('keydown',event=>{
    const key = event.key;
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(key)) return;
    event.preventDefault();
    selected = i;
    const axis = key==='ArrowLeft'||key==='ArrowRight'?0:1;
    const step = (key==='ArrowUp'||key==='ArrowLeft'?-1:1)*(event.shiftKey?5:1);
    draft[i][axis] = clamp(draft[i][axis]+step);
    paint();
  });
}
surface.addEventListener('click',event=>{
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  draft[selected] = [clamp(100*(event.clientX-box.left)/box.width),clamp(100*(event.clientY-box.top)/box.height)];
  paint();
});

function place(video,notice) {
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  try {
    image.drawImage(video,0,0);
  } catch {
    notice.textContent = 'Play the opening in this window to place choices. You can still use the buttons.';
    return;
  }
  selected = 0;
  draft = kept ? kept.map(point=>[...point]) : [[30,50],[70,50]];
  paint();
  dialog.showModal();
}

if (review) {
  const root = document.querySelector('[data-chapter-cut]');
  dialog.addEventListener('gamebrain:place-frame',()=>place(root.querySelector('video'),root.querySelector('[data-last-picture]')));
} else {
  const host = document.querySelector('[data-place-actions]');
  const edit = host.querySelector('button');
  const video = document.querySelector('#screen video');
  const untimed = document.querySelector('#untimed');
  edit.hidden = false;
  edit.addEventListener('click',()=>{
    if (!video.ended || video.seeking || video.error || !video.videoWidth || host.hidden) return;
    if (!untimed.checked) untimed.click();
    place(video,host.querySelector('small'));
  });
  function test(points) {
    kept = points;
    dialog.close();
    host.dispatchEvent(new CustomEvent('gamebrain:placed',{detail:points}));
    const pair = host.closest('[data-pair]').dataset.pair;
    for (const link of document.querySelectorAll('[data-place-review]')) {
      const url = new URL(link.href);
      url.searchParams.set('opening',pair+(points?'.'+encode(points):''));
      link.href = url;
    }
  }
  apply.addEventListener('click',()=>{ if (validPlaces(draft)) test(draft); });
  remove.addEventListener('click',()=>test(undefined));
}
dialog.querySelector('[data-cancel]').addEventListener('click',()=>dialog.close());
