import {StudioError} from '../studio-fields.mjs';

// Use only material a player can see. In particular, a place in Story Lab
// can contain a real floor plan, a camera path and photographs.
export function questLines(scene){
  const line=key=>scene[key].replace(/[\p{Cc}\u2028\u2029]+/gu,' ').trim();
  const {reveal,handoff}=scene;
  return {
    first:line('left'),second:line('right'),
    aLine:line('leftValue'),bLine:line('rightValue'),
    echoA:line('leftLater'),echoB:line('rightLater'),
    interlude:{opening:line('opening'),clue:line('clue'),line:line('line'),reminder:line('reminder'),
      replyA:line('leftReply'),replyB:line('rightReply'),echo:line('echo'),reveal,handoff}
  };
}

const bad=()=>{throw new StudioError('Choose an approved Story Lab take in this project.');};
export function readPin(genre,pin){
  if(genre!=='quest'||!pin||Array.isArray(pin)||typeof pin!=='object'||Object.keys(pin).length!==2)bad();
  const {take,review}=pin;
  for(const id of [take,review]){
    if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id))bad();
  }
  return {take,review};
}

function summary(t,review,latest=true){
  return {pin:{take:t.id,review},title:t.scene.title,version:t.version,latest,lines:questLines(t.scene)};
}

export function questStories(db,lab){
  function preview(p,token){
    const [id,review,...extra]=token.split('.');
    if(extra.length)bad();
    return summary(lab.approved(p,id,review),review);
  }
  function choices(p,cursor){
    const before=cursor==='start'?Number.MAX_SAFE_INTEGER:Number(cursor);
    if(!Number.isSafeInteger(before)||before<=0)bad();
    // Page through candidate takes. Recheck chapter and bible decisions
    // before offering one. Never fall back to its old approval.
    const candidates=db.prepare(`SELECT t.rowid seq,t.id,r.id review FROM beat_take t
      JOIN beat_review r ON r.rowid=(SELECT max(rowid) FROM beat_review WHERE take=t.id)
      WHERE t.project_id=? AND t.rowid<? AND r.decision='approve'
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      ORDER BY t.rowid DESC LIMIT 9`).all(p,before);
    const items=[];
    for(const {id,review} of candidates.slice(0,8)){
      const take=lab.open(p,id);
      if(lab.currentApproval(take,review))items.push(summary(take,review));
    }
    return {items,before:candidates.length>8?candidates[7].seq:null};
  }
  function source(p,pin){
    if(!pin)return null;
    const t=lab.open(p,pin.take);
    if(!t.reviews.some(r=>r.id===pin.review&&r.decision==='approve'))bad();
    return t;
  }
  function origin(p,pin){
    const t=source(p,pin);
    return t?summary(t,pin.review,lab.currentApproval(t,pin.review)):null;
  }
  // Only the signed-in editor needs the citation and a new comparison.
  // Keep old quests editable even if the writer moved the original passage.
  function context(p,pin){
    const t=source(p,pin);
    const item=summary(t,pin.review,lab.currentApproval(t,pin.review));
    if(t.passage){
      const {decision,start,end,revision}=t.passage;
      item.passage={decision,start,end,revision};
    }
    if(!item.latest){
      const next=t.latest===t.id?t:lab.open(p,t.latest);
      const approval=next.reviews[0]?.id;
      if(['decision','start','end'].every(k=>t.passage?.[k]===next.passage?.[k])&&lab.currentApproval(next,approval))
        item.newer=summary(next,approval);
    }
    return item;
  }
  // A saved adaptation can be edited after its source changes. Only a
  // fresh link needs a current approval. Copied words are never refreshed.
  function verify(p,pin,parent,interlude){
    if(!pin)return;
    const same=parent?.take===pin.take&&parent.review===pin.review;
    const t=same?origin(p,pin):summary(lab.approved(p,pin.take,pin.review),pin.review);
    if(JSON.stringify(t.lines.interlude)!==JSON.stringify(interlude))
      throw new StudioError('The opening no longer matches. Choose the scene again or remove its opening.',409);
  }
  return {preview,choices,origin,context,verify};
}
