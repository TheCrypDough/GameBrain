// A debug installation belongs to one exact browser build. Different games
// can coexist on the same phone without sharing an application sandbox.
export function playerApplicationId(manifest) {
  if (!/^[a-f0-9]{64}$/u.test(manifest)) throw new Error('Missing player fingerprint.');
  return 'dev.gamebrain.preview.g' + manifest.slice(0, 24);
}

export function addPlayerAndroidPreset(files, manifest) {
  const desktop = files['export_presets.cfg'].toString('utf8');
  const filters = [...desktop.matchAll(/^include_filter="([^"\r\n]*)"/gmu)];
  if (filters.length !== 2 || filters[0][1] !== filters[1][1] || desktop.includes('[preset.2]')) {
    throw new Error('Review the generated game resource filters before packaging for Android.');
  }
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
`);
}
