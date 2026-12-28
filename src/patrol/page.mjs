export const stealthIcons={'#':'▰','~':'≋','*':'◆',F:'⚑','@':'◉',G:'↗',A:'A',B:'B',C:'C',D:'D','.':'×',' ':'↶'};

export function patrolControls(control){
  return `<h2>Guard behavior</h2>
    <div class="ac-fields">${['pace','range','angle','exposure','memory','noise','signal'].map(control).join('')}</div>
    <p data-lv-distance></p>
    <button data-lv-guide>Hide sight lines</button>
    <p class="ac-hint">Light shows what a guard sees. The meter fills until they chase you. Break sight or slip quietly into reeds. They search the last place they saw or heard you, then rejoin the patrol. Contact sends you back to your checkpoint.</p>`;
}

export function patrolPads(){
  return `<div class="lv-pad lv-steer" data-lv-padbar aria-label="Touch controls">
    <button data-lv-pad="up" aria-label="Move up">↑</button>
    <button data-lv-pad="left" aria-label="Move left">←</button>
    <button data-lv-pad="down" aria-label="Move down">↓</button>
    <button data-lv-pad="right" aria-label="Move right">→</button>
    <button data-lv-pad="quiet">Sneak</button>
    <button data-lv-pad="decoy" class="ac-main">Decoy</button>
  </div>`;
}
export const patrolKeys='Collect every gold key, then reach the green exit. Move with WASD or arrows. Hold Shift or Sneak to move silently. Stop or sneak in reeds to hide. Tap the map to throw a decoy or press Space to throw forward. P pauses.';
export const patrolHelp='You are cyan. Patrols follow A to B and C to D. Collect gold keys and leave through the green exit. Walls block sight. With Footstep range on, blue tiles show where a running step can be heard. Hold Shift to inspect. Use arrows and Enter to paint, Delete to erase.';
