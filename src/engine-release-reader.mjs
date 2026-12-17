import { providerJson } from './provider-http.mjs';
import { StudioError } from './studio-fields.mjs';

// Only these public feeds can receive a lookup. The reader gets a roster ID,
// never the draft, project, chosen version, cookies or a creator-provided URL.
const repositories = new Map([
  ['godot-specialist', 'godotengine/godot-builds'], ['three-js-specialist', 'mrdoob/three.js'],
  ['bevy-specialist', 'bevyengine/bevy'], ['brutal-specialist', 'ahwootech/BRUTAL'],
  ['phaser-specialist', 'phaserjs/phaser'], ['defold-specialist', 'defold/defold'],
  ['gdevelop-specialist', '4ian/GDevelop'], ['playcanvas-specialist', 'playcanvas/engine'],
  ['babylon-js-specialist', 'BabylonJS/Babylon.js'], ['ren-py-specialist', 'renpy/renpy'],
  ['cocos-creator-specialist', 'cocos/cocos-engine'], ['monogame-specialist', 'MonoGame/MonoGame'],
  ['o3de-specialist', 'o3de/o3de']
]);

const manuals = new Map([
  ['gamemaker-specialist', ['GameMaker releases', 'https://gms.yoyogames.com/ReleaseNotes.html']],
  ['construct-specialist', ['Construct releases', 'https://www.construct.net/en/make-games/releases']],
  ['roblox-studio-specialist', ['Roblox release notes', 'https://create.roblox.com/docs/release-notes']],
  ['uefn-specialist', ['UEFN updates', 'https://dev.epicgames.com/documentation/fortnite/whats-new-in-unreal-editor-for-fortnite']],
  ['web-game-specialist', ['Browser compatibility', 'https://developer.mozilla.org/en-US/docs/Glossary/Baseline/Compatibility']],
  ['rpg-maker-specialist', ['RPG Maker MZ updates', 'https://rpgmakerofficial.com/product/mz/index.html']]
]);

// Godot distributes builds separately from the engine issue tracker.
export const issueRepository = roleId => roleId === 'godot-specialist' ? 'godotengine/godot' : repositories.get(roleId);

export function releaseSource(roleId) {
  const repo = repositories.get(roleId);
  if (repo) return { label: repo + ' releases', url: 'https://github.com/' + repo + '/releases', host: 'GitHub' };
  if (roleId === 'unity-specialist') return { label: 'Unity LTS', url: 'https://unity.com/releases/editor/archive', host: 'Unity' };
  if (manuals.has(roleId)) {
    const [label, url] = manuals.get(roleId);
    return { label, url };
  }
}

export async function fetchEngineRelease(roleId, request = fetch, channel = 'stable') {
  const repo = repositories.get(roleId);
  const unity = roleId === 'unity-specialist';
  if (!repo && !unity) throw new StudioError('Use a release page or add an excerpt for this specialist.');
  const beta = channel === 'beta' && unity;
  if (!beta && channel !== 'stable') throw new StudioError('Choose a supported release channel.');
  const stream = beta ? 'BETA' : 'LTS';
  const endpoint = unity ? 'https://services.api.unity.com/unity/editor/release/v1/releases?limit=1&stream=' + stream
    : 'https://api.github.com/repos/' + repo + '/releases/latest';
  try {
    const response = await request(endpoint, { headers: { Accept: 'application/json', 'User-Agent': 'GameBrain Studio' },
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error();
    }
    const data = await providerJson(response.body, 'Release', 512 * 1024);
    let source, label, date;
    if (unity) {
      const item = data?.results?.[0];
      const version = beta ? /^\d{4}\.\d{1,3}\.\d{1,4}b\d{1,3}$/u : /^\d{4}\.\d{1,3}\.\d{1,4}f\d{1,3}$/u;
      if (!Array.isArray(data?.results) || data.results.length !== 1 || item?.stream !== stream ||
          typeof item.version !== 'string' || !version.test(item.version)) throw new Error();
      source = 'https://unity.com/releases/editor/' + (beta ? 'beta/' : 'whats-new/') + item.version;
      label = (beta ? 'Unity beta ' : 'Unity LTS ') + item.version;
      date = item.releaseDate;
    } else {
      const tag = data?.tag_name;
      if (data?.prerelease !== false || data?.draft !== false || typeof tag !== 'string' ||
          !/^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,63}$/u.test(tag)) throw new Error();
      source = 'https://github.com/' + repo + '/releases/tag/' + tag;
      if (data.html_url !== source) throw new Error();
      label = repo + ' · ' + tag;
      date = data.published_at;
    }
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?Z$/u.test(date) ||
        new Date(date).toISOString().slice(0, 19) !== date.slice(0, 19)) throw new Error();
    return { label, published: date.slice(0, 10), source };
  } catch {
    throw new StudioError('Release details unavailable. Open the release page or add your own excerpt.', 502);
  }
}
