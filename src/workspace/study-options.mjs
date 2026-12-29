// The question can be rewritten. The options are exact excerpts from the
// editor, with an explicit choice of which facts leave this project.
export function alternatives(rows,selected){
  const option=key=>rows.filter(row=>selected.includes(row.name)).map(row=>row[key]).join(' · ');
  return {type:'compare',optionA:option('A'),optionB:option('B')};
}
