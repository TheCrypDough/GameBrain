// Keep the button beside its render. The browser borrows only this media URL and its caption tracks.
const aspects = { landscape: '16:9', portrait: '9:16', feed: '4:5', square: '1:1' };

export function openingCheck(format, sound = true) {
  if (!Object.hasOwn(aspects, format)) return '';
  return `<button type="button" class="quiet" data-opening-check="${aspects[format]}"${sound ? '' : ' data-silent'}
    aria-haspopup="dialog" hidden>Test the opening · 2 s muted</button>`;
}

export function openingScript(integrity) {
  return `<script type="module" src="/opening-check.js"${integrity ? ` integrity="${integrity}"` : ''}></script>`;
}
