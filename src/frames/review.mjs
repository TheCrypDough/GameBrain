export function sheetReview(saved){
  const {id,title,version,mode,sheet:{plan,parts,atlas,missing,unused}}=saved;
  const panel=mode==='panels',effect=mode==='flipbook';
  const {w,h}=parts[0].rect;
  const focus=panel?'Editor, pick a panel and check the action boundaries. Continuity Editor, name a visual match or edge to inspect.':
    (effect?'VFX Artist, test the impact at speed. ':'Animator, pick one seam and a pivot test. ')+
      'Performance QA Specialist, explain how to measure the texture cost against a smaller version.';
  const assembly=panel?parts.map(p=>`Panel ${p.cell} · ${p.from}–${p.to} at ${plan.fps} fps`):[
    `${atlas.width} × ${atlas.height}, ${(atlas.width*atlas.height*4/1048576).toFixed(2)} MiB raw RGBA`,
    `Pivot ${plan.pivotX}%, ${plan.pivotY}%. ${unused.length} unused cells. ${missing.length} expected actions missing.`,
    ...plan.states.slice(0,8).map((state,i)=>`Action ${i+1} · ${state.first}–${state.last} · ${state.speed} fps · ${state.loop?'loop':'once'}`)
  ];
  const question=`Frame sheet v${version} · ${parts.length} cells · ${w} × ${h} source pixels per cell. Layout only. Files unseen.\n`+
    assembly.join('\n')+'\n'+focus;
  return {title,version,assembly,question,link:'/content/frames/'+id+'#results',reopen:'Open this sheet',
    disclosure:'The draft includes layout and timing. Files, titles, state names, review notes and costs stay here.',
    crew:panel?['editor','continuity-editor']:[effect?'vfx-artist':'animator','performance-qa-specialist']};
}
