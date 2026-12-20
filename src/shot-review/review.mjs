// A question carries measured information, never the name of the file,
// raw pixels, transcript, audio, director's notes or private prompt.
export function shotReview(store,p,id,editId){
  const edits=store.library.edits;
  const item=edits.shots.find(p,editId,id);
  const saved=edits.open(p,editId);
  const {rows,fps}=item.report;
  const candidates=rows.map((row,i)=>({row,diff:i?Math.abs(row.luma-rows[i-1].luma):0}))
    .sort((a,b)=>b.diff-a.diff).slice(0,7).sort((a,b)=>a.row.from-b.row.from);
  const assembly=candidates.map(({row,diff})=>
    `${row.from}–${row.to} · ${row.join} · ${row.motion} · brightness ${row.luma}, change ${diff} · ${row.confidence}`);
  return {title:'Shot review',version:saved.version,assembly,
    question:`Primary recording · ${fps} fps · ${rows.length} shots. Selected source frames, end excluded. No footage or sound attached. Motion describes the image. Cuts can be estimates.\n${assembly.join('\n')}\nEditor, suggest a pacing check at one join. Continuity editor, describe what to watch for there. Color specialist, suggest a brightness check. Sound designer, carry that same moment into a listening test. Identify one detail to protect.`,
    crew:['editor','continuity-editor','color-gradients-specialist','sound-effects-designer'],
    link:'/content/recordings/'+editId+'/shots/'+id,reopen:'Open shot review',
    disclosure:'The draft uses measured values and timing. Video, sound, words, filenames and personal directions stay out.'};
}
