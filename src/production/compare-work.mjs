import {choiceMenu,responses} from './choice-panel.mjs';
import {together} from './picture.mjs';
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
  const same=comparison&&comparison[0].id===comparison[1].id;
  const close=comparison?link+'?compare='+comparison[0].id+'&with='+comparison[1].id+'#compare-saves':'';
  const compare=([a,b])=>`${together(link,[a,b],e,view)}
    ${view.trial?`<a class="pp-original" href="${e(close)}">← Return to both saved versions</a>`:''}
    ${view.alternatives?.length?choiceMenu(view,e):''}
    ${responses(view,e)}
    ${view.trial?'':changeTable(a,b,e)||'<p>Open either version to review its full settings.</p>'}
    <a href="${link}#piece-work">Back to latest saves</a>`;
  return `<details class="pp-versus" id="compare-saves"${comparison?' open':''}>
    <summary>Compare two saves</summary>
    ${!comparison?'<p>Compare pictures and settings without creating a test. The original saves stay unchanged.</p>':
      same?'<p>Both selections open the same version. Pick another one to compare.</p>':compare(comparison)}
    ${choose}
  </details>`;
}
