import './replay-render.js';

const sides = [...document.querySelectorAll('[data-crew-version]')];
const controls = document.querySelector('.crew-switch');
const tabs = [...controls.querySelectorAll('button')];
const phone = matchMedia('(max-width: 760px)');

function select(index) {
  sides.forEach((side, i) => {
    tabs[i].setAttribute('aria-pressed', String(i === index));
    side.toggleAttribute('data-selected', i === index);
    if (i !== index) side.querySelector('video')?.pause();
  });
}

select(0);
controls.hidden = false;
sides.forEach((side, i) => {
  tabs[i].onclick = () => {
    select(i);
    if (side.getBoundingClientRect().top < controls.getBoundingClientRect().bottom - 1) {
      controls.parentElement.scrollIntoView({ block: 'start' });
    }
  };
  // Notes can start either replay, even when the other tab is selected.
  side.querySelector('button').addEventListener('click', () => select(i), true);
  const video = side.querySelector('video');
  if (video) {
    const cue = () => {
      if (video.paused && !video.currentTime) video.currentTime = Number(side.querySelector('button').dataset.start);
    };
    if (video.readyState) cue();
    else video.addEventListener('loadedmetadata', cue, { once: true });
    video.addEventListener('play', () => select(i));
    return;
  }
  // Each isolated player keeps its own moves while the creator switches sides.
  const frame = side.querySelector('iframe');
  const button = side.querySelector('[data-play-decision]');
  const payload = { game: JSON.parse(frame.dataset.story), start: Number(button.dataset.playDecision) };
  let channel;
  window.addEventListener('message', event => {
    if (channel || event.origin !== 'null' || event.source !== frame.contentWindow ||
        event.data !== 'story-rehearsal' || !event.ports[0]) return;
    channel = event.ports[0];
    channel.postMessage(payload);
  });
  button.onclick = () => {
    if (channel) channel.postMessage(payload);
    frame.scrollIntoView({ block: 'nearest' });
    frame.focus({ preventScroll: true });
  };
  frame.hidden = false;
  frame.src = '/story-rehearsal.html';
  button.hidden = false;
});
phone.addEventListener('change', () => select(tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true')));
