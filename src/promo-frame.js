export function promoFrame(monitor) {
  const video = monitor.querySelector('video');
  const backdrop = monitor.querySelector('canvas');
  const context = backdrop.getContext('2d');
  // Reuse the decoded frame at low resolution for the blurred bars.
  function paint() {
    if (backdrop.hidden || !context || video.readyState < 2) return;
    const w = video.videoWidth, h = video.videoHeight;
    const ratio = monitor.clientWidth / monitor.clientHeight;
    if (!ratio || !Number.isFinite(ratio) || !w || !h) return;
    const sw = Math.min(w, h * ratio), sh = Math.min(h, w / ratio);
    context.drawImage(video, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, backdrop.width, backdrop.height);
  }
  video.addEventListener('loadeddata', paint);
  video.addEventListener('seeked', paint);
  video.addEventListener('timeupdate', paint);
  return (shape, fill, focus) => {
    monitor.dataset.shape = shape;
    video.style.objectFit = fill ? 'cover' : 'contain';
    backdrop.hidden = fill;
    paint();
    video.style.objectPosition = fill ? focus + '% ' + focus + '%' : 'center';
  };
}
