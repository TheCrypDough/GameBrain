// Reuse the handoffs offered by the specialist editors.
export function connected(links,reasons){
  return Object.fromEntries(Object.entries(reasons).map(([to,why])=>[to,
    [why,...links.filter(edge=>edge[2]===to).map(([from,key])=>[from,key])]]));
}
