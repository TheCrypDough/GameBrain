import {roles,roleNames} from './costume.mjs';

const labels={...roleNames,ally:'Recruited ally',keeper:'Quest keeper'};
export function castPanel(base){
  return `<details data-q-casting class="qr-casting">
    <summary>Cast the 3D game</summary>
    <p>Pick a performance from this project. The character keeps their appearance. The keeper waits in town. Your ally joins you when recruited.</p>
    ${roles.map(role=>`<div class="qr-player">
      <canvas width="180" height="232" data-q-portrait="${role}" aria-hidden="true"></canvas>
      <div>
        <label>${labels[role]} · <span data-q-role="${role}" dir="auto"></span>
          <select data-q-cast="${role}"></select>
        </label>
        <a data-q-performance="${role}" hidden target="_blank" rel="noopener">Open performance ↗</a>
      </div>
    </div>`).join('')}
    <div class="qr-row">
      <button type="button" data-q-earlier>Older performances</button>
      <button type="button" data-q-refresh>Refresh list</button>
      <button type="button" data-q-restore-cast hidden>Undo cast changes</button>
    </div>
    <p data-q-cast-status role="status"></p>
    <p><a href="${base}/actors" target="_blank" rel="noopener">Create a performance ↗</a>, then refresh this list. Choose <b>Explore in 3D</b> to play.</p>
    <p>Saving pins these versions. Browser players see the selected appearances. Godot kits include the character models. The illustrated map, party, quest JSON and progress saves keep their existing format.</p>
  </details>`;
}
