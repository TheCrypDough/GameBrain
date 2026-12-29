export function trialContent(base,trial,play,e){
  const {player,level,id,index,position,source,mode,checks,changes,stamp}=trial;
  const link=base+'/levels?tryTeams='+id+'.'+index+'.';
  const total=player.sources.length+level.sources.length;
  const match=mode==='brief';
  const chosen=changes.filter(c=>c.selected===c.brief).map(c=>c.key);
  const fields=changes.map(row=>{
    const active=chosen.includes(row.key);
    const swapped=active?chosen.filter(key=>key!==row.key):[...chosen,row.key];
    const which=!swapped.length?'team':swapped.length===changes.length?'brief':'mix-'+swapped.sort().join('-');
    return `<li>
      <strong>${e(row.label)}</strong>
      <span>${e(row.selected)} <small>· ${active?'brief':'team'}</small></span>
      <a href="${link}${which}" aria-label="Try ${e(row.label)} from ${active?'the team':'your brief'} · ${e(active?row.team:row.brief)}"
        data-run-choice="${row.key}">Try ${e(active?row.team:row.brief)} ↻</a>
    </li>`;
  }).join('');
  return `<section class="ac tr-play" data-run-preview="${source}" data-root="${base}" data-level="${level.id}" data-player="${player.id}" data-stamp="${stamp}">
    <div class="ac-links">
      <a href="${base}/workspace/lineups?room=${id}">← Producer room</a>
      <a href="${base}/levels?from=${player.workflow}">Change player directions</a>
      <a href="${base}/levels?from=${level.workflow}">Change level directions</a>
    </div>
    <header class="ac-head">
      <div>
        <h1>${e(player.data.character)} · ${e(level.data.route)}</h1>
        <p class="ac-hint">Private rehearsal · Steps ${position} and ${index} · ${total} team choices</p>
      </div>
      <button data-run-save class="ac-main" disabled>Save player and level</button>
    </header>
    <p role="status" data-run-status>Preparing the preview…</p>
    ${changes.length?`<div class="tr-version">
      <div class="ac-links">
        <strong>${match?'From your brief':mode==='team'?'Team proposal':'Your mix'}</strong>
        <a href="${link}${match?'team':'brief'}" data-run-compare>Try all ${match?'team choices':'from brief'} →</a>
        ${mode.startsWith('mix-')?`<a href="${link}team">Try all team choices →</a>`:''}
      </div>
      <ul>${fields}</ul>
    </div>`:''}
    ${play}
    <div class="tr-check">
      <h2>What to try</h2>
      <p>${e(checks.find(v=>v.landing)?.landing??'Compare a short tap and a held jump. Can you read the direction of travel before landing?')}</p>
      <details><summary>Check the directions and credits</summary>
        <p>Only the settings used here go into your private save. You can change individual actions in Cel Studio afterward.</p>
        <ul>${checks.map(row=>`<li>
          <a href="${base}/missions/${row.mission}#task-${row.task}">${e(row.person)} ↗</a>
          <div>${row.settings.map(option=>e(option.label)+' · '+e(option.value)+(option.held?' (fixed)':option.adopted?'':' (from brief)')).join(' / ')}</div>
          <p dir="auto">${e(row.test)}</p></li>`).join('')}</ul>
      </details>
    </div>
  </section><script type="module" src="/levels/team-play-client.mjs"></script>`;
}
