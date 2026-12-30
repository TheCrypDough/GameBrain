import {changeTable} from './work-settings.mjs';

export function compareSaves(view,e){
  const {work,comparison,selected,base}=view;
  const link=base+'/'+selected.plan+'/'+selected.id;
  const options=[...work.rows];
  for(const r of comparison??[])if(!options.some(item=>item.id===r.id))options.push(r);
  if(options.length<2&&!comparison)return '';
  function list(pick){
    return options.map(r=>`<option value="${r.id}"${r.id===pick?' selected':''}>${e(r.title)} · ${e(r.detail)} · ${e(r.versionId.slice(0,8))}</option>`).join('');
  }
  const first=options[0],prior=options.slice(1).find(r=>r.kind===first?.kind)??options[1];
  const choose=options.length>1?`<form action="${link}#compare-saves" method="get" rel="noopener" class="pp-pair">
      <label>Before<select name="compare">${list(comparison?.[0].id??prior.id)}</select></label>
      <label>Now<select name="with">${list(comparison?.[1].id??first.id)}</select></label>
      <button class="quiet">Compare versions</button>
    </form>`:'';
  const header=(r,when)=>`<div><small>${when} · Plan v${r.planVersion}</small>
    <a href="${e(r.href)}" target="_blank" rel="noopener">${e(r.label)} ↗</a>
    <small>${e(r.detail)}</small></div>`;
  return `<details class="pp-versus" id="compare-saves"${comparison?' open':''}>
    <summary>Compare two saves</summary>
    <p>Compare editor settings on this page without creating a test. The original saves stay unchanged.</p>
    ${comparison?`<div class="pp-fields">${header(comparison[0],'Before')}${header(comparison[1],'Now')}</div>
      ${comparison[0].id===comparison[1].id?'<p>Both selections open the same version. Pick another one to compare.</p>':
        changeTable(comparison[0],comparison[1],e)||'<p>Open both editors to compare this work across formats.</p>'}
      <a href="${link}#piece-work">Back to latest saves</a>`:''}
    ${choose}
  </details>`;
}
