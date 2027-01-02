// Build silent picture previews only when the creator asks for a comparison.
export async function viewFrame(payload,canvas,signal,limit=800){
  const {kind,clip,plan,figures,base}=payload;
  if(kind==='landscape'){
    const {landscapeView}=await import('./view-landscape.js');
    return landscapeView(payload.data,canvas,signal,payload.data?null:payload,limit);
  }
  if(kind==='rules'){
    const [{player},{illustrate}]=await Promise.all([import('../rule-lab/play.mjs'),import('../rule-lab/scene.mjs')]);
    signal.throwIfAborted();
    const first=player(payload.game)([]);
    const board=illustrate(payload.game,first);
    board.removeAttribute('aria-hidden');
    board.setAttribute('role','img');
    board.setAttribute('aria-label',canvas.getAttribute('aria-label')??first.heading);
    canvas.replaceWith(board);
    return {draw:()=>first.measure};
  }
  if(kind==='level'){
    const {viewLevel}=await import('./view-level.js');
    return viewLevel(payload,canvas,signal);
  }
  if(kind==='drawing'){
    const [{renderer,setSize},{exposures}]=await Promise.all([import('../cels/paint.mjs'),import('../cels/model.mjs')]);
    signal.throwIfAborted();
    setSize(canvas,clip.size,limit);
    const paint=renderer(),{frames,poses}=exposures(clip);
    if(clip.transparent)canvas.classList.add('pp-clear');
    return {frames,fps:clip.fps,draw(n){
      const pose=poses.find(p=>n<p.end).index;
      paint(canvas,clip,pose);
      return 'Pose '+(pose+1)+' of '+poses.length;
    }};
  }
  if(kind!=='scene')throw Error('No picture editor');
  const [{setup},{stageTime,sceneModels,frameAt}]=await Promise.all([
    import('../figure/stage-frame.mjs'),import('../figure/stage.mjs')]);
  signal.throwIfAborted();
  const {fps,frames,width,height}=stageTime(plan);
  const paint=setup({figures,plan},canvas,Math.min(1,limit/Math.max(width,height)));
  signal.addEventListener('abort',paint.close,{once:true});
  const pending=sceneModels(plan).map(([slot,asset])=>paint.loadModel(base+'/film-stage?model='+asset.version,slot));
  if(plan.plate)pending.push(paint.loadImage(base+'/content/launch-clips/images/'+plan.plate.version));
  await Promise.all(pending);
  signal.throwIfAborted();
  return {frames,fps,trial:{plan,figures,canvas,paint},draw(n){
    paint(n);
    return 'Shot '+(frameAt(plan,n).interval.index+1)+' of '+plan.shots.length;
  }};
}
