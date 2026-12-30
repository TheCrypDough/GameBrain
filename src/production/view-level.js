// Share the saved map and set renderers. No play loop, editor tools or game input.
export async function viewLevel({data,genre},canvas,signal){
  if(genre==='quest'){
    const [{atlas,width,height},{begin}]=await Promise.all([import('../quest/atlas.mjs'),import('../quest/rules.mjs')]);
    signal.throwIfAborted();
    canvas.width=width;canvas.height=height;
    atlas(canvas)(data,begin());
    return {draw:()=>'Quest map'};
  }
  if(genre==='voxel'){
    const [{layout},{mapPanel,summit}]=await Promise.all([import('../voxel/track.mjs'),import('../voxel/map.mjs')]);
    signal.throwIfAborted();
    canvas.width=canvas.height=672;
    const world=layout(data),{x,z}=world.points[0];
    mapPanel(canvas,()=>{})(world,summit(world.volume,x,z),1,true);
    canvas.onclick=null;
    return {draw:()=>'Island from above'};
  }
  if(genre==='life'){
    const [{stage},{begin}]=await Promise.all([import('../life/scene.mjs'),import('../life/rules.mjs')]);
    signal.throwIfAborted();
    canvas.classList.add('pp-home');
    const room=stage(canvas);
    signal.addEventListener('abort',room.dispose,{once:true});
    room.show(data,begin(data),'over');
    return {draw:()=>'Starting rooms'};
  }
  const sets={
    scroll:()=>Promise.all([import('../levels/track.mjs'),import('../levels/art.mjs')]),
    shooter:()=>Promise.all([import('../range/track.mjs'),import('../range/art.mjs')]),
    stealth:()=>Promise.all([import('../patrol/track.mjs'),import('../patrol/art.mjs')])
  };
  const [{layout,columns,visible},{paint}]=await sets[genre]();
  signal.throwIfAborted();
  canvas.width=960;canvas.height=560;
  const world=layout(data),scroll=genre==='scroll';
  const options={grid:false,arcOn:true,...(genre==='shooter'&&{cursor:{x:-2,y:-2}})};
  return {pan:scroll?columns-visible:0,draw(n,pan){
    paint(canvas,data,world,scroll?pan:0,options);
    return scroll?'Tiles '+(pan+1)+'–'+(pan+visible):genre==='stealth'?'Patrol routes':'Arena layout';
  }};
}
