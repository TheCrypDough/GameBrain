// Only callers that have read the saved work in this project may request its
// original versions. This is a prompt to pin them again, never a write.
export function missingPins(db,project,pairs){
  const find=db.prepare(`SELECT v.id,v.asset_id AS asset,a.title,v.label
    FROM library_version v JOIN library_asset a ON a.id=v.asset_id WHERE v.id=?
    AND NOT EXISTS(SELECT 1 FROM project_library_version p WHERE p.project_id=? AND p.version_id=v.id)`);
  return pairs.flatMap(([role,key])=>{
    const item=key&&find.get(key,project);
    return item?[{role,...item}]:[];
  });
}

export function pinRepair({missing,project,back,retry,work},e){
  return `<section class="ot-desk">
    <a href="${e(back)}">← ${e(project.title)}</a>
    <header><h1>Restore this ${e(work)}</h1></header>
    <p>Pin each version below to ${e(project.title)}. Then return here to reopen the same ${e(work)}.</p>
    <div class="ot-list">${missing.map(m=>`<a target="_blank" rel="noopener"
      href="/studio/library/assets/${e(m.asset)}#version-${e(m.id)}">
      <span>${e(m.role)}</span>${e(m.title)} · ${e(m.label)} ↗</a>`).join('')}</div>
    <a class="action" href="${e(retry)}">Reload ${e(work)}</a></section>`;
}
