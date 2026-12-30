// Ranges are offsets into a single saved screenplay scene. Gaps describe
// coverage of the words, not a judgment about the quality of the pictures.
export function gaps(body,spans){
  const uncovered=[];
  function add(a,b){
    const part=body.slice(a,b);
    if(!part.trim())return;
    const start=a+part.length-part.trimStart().length;
    uncovered.push({start,end:start+part.trim().length});
  }
  let cursor=0;
  for(const {start,end} of spans){
    if(start>cursor)add(cursor,start);
    cursor=Math.max(cursor,end);
  }
  add(cursor,body.length);
  return uncovered;
}

export function sequencePlan(scenes,picks,split,limits){
  const selected=new Set(picks),items=[],warnings=[],problems=[];
  let frames=0,bytes=0,millis=0,clips=0,missing=0,overlap=false,short=false;
  const lost=()=>{if(!problems.length)problems.push('Choose one available, pinned movie for each section you want to include.');};
  if(picks.length!==selected.size)lost();
  for(const scene of scenes){
    let end=0,found=false;
    for(const part of scene.parts){
      let filled=false;
      for(const board of part.boards)for(const movie of board.movies){
        if(!selected.has(movie.id))continue;
        selected.delete(movie.id);
        if(filled||!movie.ready||!board.current)lost();
        if(end>part.start)overlap=true;
        end=Math.max(end,part.end);
        items.push({movie,board:board.id,part:part.start,scene:scene.number});
        frames+=movie.frames;
        bytes+=movie.bytes;
        millis+=movie.duration;
        clips+=split?movie.shots.length:1;
        if(split&&movie.shots.some(s=>s.endMs-s.startMs<100))short=true;
        found=filled=true;
      }
    }
    if(!found)missing++;
  }
  if(selected.size)lost();
  if(!items.length&&!problems.length)problems.push('Choose footage to start a sequence.');
  if(new Set(items.map(item=>item.movie.format)).size>1)problems.push('Use one frame shape per cut. Choose all wide or all vertical footage.');
  if(clips>limits.maxClips)problems.push('Select fewer scenes'+(split?' or keep each movie together':'')+'. A cut can have up to '+limits.maxClips+' clips.');
  if(millis>limits.maxDuration)problems.push('Choose up to 20 minutes per cut.');
  if(bytes>limits.maxSourceBytes)problems.push('Choose up to 512 MiB of footage per cut.');
  if(short)problems.push('A shot is under 0.1 seconds. Keep these movies together or change the timing.');
  if(overlap)warnings.push('Some ranges overlap. Watch for repeated action.');
  if(missing&&items.length)warnings.push(missing===1?'One scene is left out.':missing+' scenes are left out.');
  return {items,clips,frames,bytes,millis,missing,problems,warnings};
}
