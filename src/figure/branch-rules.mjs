export const maxScenes=12;
export const exits=['left','right'];
const check=(condition,why)=>{if(!condition)throw Error(why);};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export function revisionId(value){return typeof value==='string'&&uuid.test(value);}

// The list order belongs to the creator. Position zero opens the film.
// Validate every destination, then count endings by route, including
// reconverging branches. The audience only receives numeric destinations.
export function connectScenes(input){
  check(Array.isArray(input)&&input.length>=2&&input.length<=maxScenes,'Connect 2 to '+maxScenes+' scenes to make a film.');
  const seen=new Set();
  const rows=input.map(row=>{
    check(row&&revisionId(row.id)&&Object.keys(row).length===3&&exits.every(side=>row[side]===null||revisionId(row[side])),
      'Choose a saved playable revision for each scene and each link.');
    check(!seen.has(row.id),'Use each playable revision once. Multiple paths can lead to that same scene.');
    seen.add(row.id);
    return {id:row.id,left:row.left,right:row.right};
  });
  const targets=rows.map((row,i)=>exits.map(side=>{
    if(!row[side])return -1;
    const n=rows.findIndex(r=>r.id===row[side]);
    check(n>=0,'Choose a destination on this film for scene '+(i+1)+'.');
    return n;
  }));
  const visiting=new Set(),totals=new Map();
  function follow(i){
    if(i===-1)return 1;
    check(!visiting.has(i),'A path loops back to scene '+(i+1)+'. Connect it to an ending instead.');
    if(totals.has(i))return totals.get(i);
    visiting.add(i);
    const count=follow(targets[i][0])+follow(targets[i][1]);
    totals.set(i,count);visiting.delete(i);
    return count;
  }
  const count=follow(0);
  if(totals.size!==rows.length){
    const n=rows.findIndex((_,i)=>!totals.has(i));
    throw Error('Scene '+(n+1)+' cannot be reached. Connect a choice to it or remove it.');
  }
  return {rows,targets,count};
}
