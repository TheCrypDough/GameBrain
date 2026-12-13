// A debug installation belongs to one exact browser build. Different games
// can coexist on the same phone without sharing an application sandbox.
export function playerApplicationId(manifest) {
  if (!/^[a-f0-9]{64}$/u.test(manifest)) throw new Error('Missing player fingerprint.');
  return 'dev.gamebrain.preview.g' + manifest.slice(0, 24);
}

// Keep the silhouette inside the central circle so round Android launchers
// can crop the background without clipping the book, boat or aircraft.
const icons = {
  story: ['#2d165e', '#ad3974', `
    <path fill="#ffbd53" d="M50 13 53 23 62 26 53 29 50 39 47 29 38 26 47 23Z"/>
    <path d="M20 33Q36 33 47 43V72Q36 63 20 63ZM80 33Q64 33 53 43V72Q64 63 80 63Z"/>
    <path fill="none" stroke="#ffbd53" stroke-width="4" d="M17 68Q34 68 46 78H54Q66 68 83 68"/> `],
  launch: ['#071f45', '#007988', `
    <path fill="#ff914d" d="M45 20H55V27H65L71 44 50 37 29 44 35 27H45Z"/>
    <path d="M20 52 48 43V68L33 62ZM80 52 52 43V68L67 62Z"/>
    <path fill="none" stroke="#60f2dc" stroke-width="5" d="M19 75Q28 67 39 73T61 73Q72 67 81 75"/>`],
  flight: ['#112e64', '#3469bd', `
    <path fill="#ffbf49" d="M16 62 36 55 33 61 16 66ZM84 62 64 55 67 61 84 66Z"/>
    <path d="M50 14Q56 16 56 34L83 51V57L56 49 54 66 64 74V78L50 75 36 78V74L46 66 44 49 17 57V51L44 34Q44 16 50 14Z"/>`]
};

function launcherIcons(kind) {
  const [top, bottom, artwork] = icons[kind];
  const svg = (content, box = '0 0 100 100') => Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="${box}">\n${content}\n</svg>\n`);
  const sky = `<defs><linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#sky)"/>`;
  const symbol = `<g fill="#fffbee">${artwork}</g>`;
  // The launcher masks and animates the central 72 dp of a 108 dp layer.
  const padded = '-25 -25 150 150';
  return {
    'player-icon.svg': svg(sky + symbol),
    'player-sky.svg': svg(sky),
    'player-symbol.svg': svg(symbol, padded),
    'player-themed.svg': svg(symbol.replaceAll(/#[a-f0-9]{6}/gu, '#ffffff'), padded)
  };
}

export function addPlayerAndroidPreset(files, manifest, kind) {
  const desktop = files['export_presets.cfg'].toString('utf8');
  const filters = [...desktop.matchAll(/^include_filter="([^"\r\n]*)"/gmu)];
  if (filters.length !== 2 || filters[0][1] !== filters[1][1] || desktop.includes('[preset.2]')) {
    throw new Error('Review the generated game resource filters before packaging for Android.');
  }
  // Godot requires this at import time even for a story drawn entirely in code.
  const project = files['project.godot'].toString('utf8');
  if (!project.includes('[rendering]') || !project.includes('[application]')) throw new Error('Missing Godot settings for Android.');
  Object.assign(files, launcherIcons(kind));
  // Keep headless asset imports serial after intermittent worker-thread
  // failures in Godot 4.7.2. This leaves gameplay threading unchanged.
  files['project.godot'] = Buffer.from(project
    .replace('[application]', '[application]\nconfig/icon="res://player-icon.svg"')
    .replace('[rendering]', '[editor]\nimport/use_multiple_threads=false\n\n[rendering]\ntextures/vram_compression/import_etc2_astc=true'));
  files['export_presets.cfg'] = Buffer.from(desktop.trimEnd() + `

[preset.2]

name="Android"
platform="Android"
runnable=false
dedicated_server=false
export_filter="all_resources"
include_filter="${filters[0][1]}"
exclude_filter="smoke.gd"
encrypt_pck=false
encrypt_directory=false

[preset.2.options]

gradle_build/use_gradle_build=false
architectures/armeabi-v7a=false
architectures/arm64-v8a=true
architectures/x86=false
architectures/x86_64=true
package/unique_name="${playerApplicationId(manifest)}"
package/signed=true
launcher_icons/adaptive_foreground_432x432="res://player-symbol.svg"
launcher_icons/adaptive_background_432x432="res://player-sky.svg"
launcher_icons/adaptive_monochrome_432x432="res://player-themed.svg"
`);
}
