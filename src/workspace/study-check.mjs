// This annotation belongs to the owner view. Keep proposals verbatim.
// It flags an unsupported figure, not the truth of the surrounding prose.
function figures(text){
  return (text.normalize('NFKC').match(/(?<![\p{L}\d])\d+(?:[.,]\d+)?(?:\s*%)?/gu)??[])
    .map(number=>number.replace(/\s+/gu,''));
}
export function extraFigures({brief,optionA,optionB},basis){
  const known=new Set(figures([brief,optionA,optionB].join('\n')));
  return [...new Set(figures(basis).filter(value=>!known.has(value)))];
}

export function studioCheck(proof,pick,options,basis,e){
  if(!proof)return '';
  const facts=proof[pick],missing=extraFigures(options,basis);
  if(!facts&&!missing.length)return '';
  return `<div data-checked-result class="studio-measure">
    ${facts?`<p><strong>Studio check · ${pick}</strong> ${e(facts.result)}</p>`:''}
    ${facts?.attention?`<p class="studio-flag">${e(facts.attention)}</p>`:''}
    ${missing.length?`<p class="studio-flag">Figures in the reason that were absent from the question and options · ${e(missing.join(', '))}</p>`:''}
  </div>`;
}
