// The offline player can demonstrate the level even without a Studio host.
// Compute once, in short slices. Finding a run never replaces live progress.
export function watch(root,game,search){
  const el=key=>root.querySelector('[data-lv-'+key+']');
  const find=el('find'),report=el('report'),show=el('watch'),own=el('own');
  root.inert=false;
  if(!game.start()){find.hidden=true;return;}
  const label=find.textContent;
  let active=null;
  find.onclick=()=>{
    if(active){
      cancelAnimationFrame(active.frame);
      active=null;
      find.textContent=label;
      report.textContent='Search stopped. Resume to keep playing.';
      return;
    }
    game.pause();
    const job=active={moves:search()};
    find.textContent='Cancel search';
    report.textContent='Looking for a route…';
    function advance(){
      if(active!==job)return;
      const start=performance.now();
      let next;
      do{next=job.moves.next();}while(!next.done&&performance.now()-start<7);
      if(!next.done){job.frame=requestAnimationFrame(advance);return;}
      active=null;
      const {ok,controls}=next.value;
      find.hidden=true;
      report.textContent=(ok?'Found a route in '+(controls.length/60).toFixed(2)+' seconds.':'No finish in this search.')+
        (controls.length?' Watching starts a new run.':' Resume to keep playing.');
      if(!controls.length)return;
      show.hidden=false;
      show.textContent=ok?'Watch route':'Watch attempt';
      show.onclick=()=>{
        if(game.start(controls))own.hidden=false;
      };
      own.onclick=()=>{if(game.start())own.hidden=true;};
      if(document.activeElement===find)show.focus();
    }
    job.frame=requestAnimationFrame(advance);
  };
}
