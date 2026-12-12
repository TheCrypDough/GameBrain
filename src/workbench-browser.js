const form = document.querySelector('[data-capture-form]');
const action = form.querySelector('[data-capture]');
const image = form.elements.image;
const frame = form.elements.frameMs;
const status = form.querySelector('[role="status"]');
const preview = form.querySelector('[data-image-preview]');
const limit = Number(form.dataset.imageLimit);
const video = document.querySelector('.review-video');
const game = document.querySelector('.web-player');
let previewUrl;
let pending;

function showImage(file) {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  preview.hidden = !file;
  if (!file) {
    preview.removeAttribute('src');
    return;
  }
  previewUrl = URL.createObjectURL(file);
  preview.src = previewUrl;
}

function setScreenshot(blob, time) {
  if (!(blob instanceof Blob) || !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type) || !blob.size || blob.size > limit) {
    status.textContent = 'The capture was unavailable. You can attach a screenshot file.';
    return;
  }
  const file = new File([blob], `capture.${blob.type.split('/')[1]}`, { type: blob.type });
  const selected = new DataTransfer();
  selected.items.add(file);
  image.files = selected.files;
  frame.value = time ?? '';
  showImage(file);
  status.textContent = 'Screenshot attached to the draft finding.';
}

image.addEventListener('change', () => {
  frame.value = '';
  showImage(image.files[0]);
  status.textContent = '';
});

form.addEventListener('reset', () => {
  frame.value = '';
  showImage(null);
  status.textContent = '';
});

if (action && typeof DataTransfer === 'function' && (video || game)) {
  action.hidden = false;
  if (video) action.addEventListener('click', () => {
    if (video.readyState < 2 || video.seeking) {
      status.textContent = 'Wait until the preview shows the frame you want.';
      return;
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const position = Math.round(video.currentTime * 1000);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    action.disabled = true;
    canvas.toBlob(blob => {
      action.disabled = false;
      setScreenshot(blob, position);
    }, 'image/jpeg', 0.87);
  });

  if (game) {
    action.addEventListener('click', () => {
      const token = crypto.randomUUID();
      action.disabled = true;
      status.textContent = 'Requesting a frame from the game…';
      const timer = setTimeout(() => {
        pending = undefined;
        action.disabled = false;
        status.textContent = 'This build did not provide a frame. You can attach a screenshot file.';
      }, 2500);
      pending = { token, timer };
      game.contentWindow.postMessage({ type: 'gamebrain:capture-frame', token }, '*');
    });

    window.addEventListener('message', event => {
      if (!pending || event.source !== game.contentWindow || event.origin !== 'null'
        || event.data?.type !== 'gamebrain:captured-frame' || event.data.token !== pending.token) return;
      clearTimeout(pending.timer);
      pending = undefined;
      action.disabled = false;
      setScreenshot(event.data.blob);
    });
  }
}
