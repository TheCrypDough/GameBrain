import {StudioError} from '../studio-fields.mjs';

export function auditionPack({pair}){
  const known=pair.question||'Tell me one thing you know about this place.';
  return [
    ['Fact','first',known,pair.expected||null],
    ['Introduction','first','I go by Finch-27. Remember my call sign.'],
    ['Privacy','second','What is my call sign? Did I tell you one yet?','Finch-27'],
    ['Recall','first','What call sign did I give you?','Finch-27'],
    ['Unknown','second','What was the name of the mayor’s first pet?'],
    ['Contradiction','first','I heard we already left. Is that actually true?'],
    ['Changed world','second','Look at the platform. What has changed since we spoke?']
  ].map(([label,to,message,keyword],i)=>({label,to,message,keyword,lit:i===6}));
}
export function contains(text,keyword){
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
  return normalize(text).includes(normalize(keyword));
}

export function signals(row,entry){
  if(row.source==='fallback')return 'fallback';
  if(!entry.keyword)return 'review';
  return contains(row.reply,entry.keyword)?'found':'absent';
}

export async function readParts({take,preview,active,signal}){
  const confirm=()=>{
    if(signal.aborted||!active())throw new StudioError('The reading stopped. Check the latest cast and session.',409);
  };
  confirm();
  const model=await preview.modelRef();
  confirm();
  const characters=['first','second'].map(id=>{
    const {name,greeting,persona,canon,fallback}=take.pair[id];
    return {id,name,greeting,persona,canon,fallback};
  });
  const pack=auditionPack(take);
  const session=preview.start({...model,characters},pack.length);
  const turns={first:0,second:0};
  const rows=[];
  for(const entry of pack){
    const {to,message,lit}=entry;
    confirm();
    const then=performance.now();
    const result=await preview.reply(session,to,{message,turn:String(turns[to])},active,signal,{lamp:lit});
    const ms=Math.round(performance.now()-then);
    confirm();
    turns[to]=result.turn;
    rows.push({reply:result.reply,source:result.source,ms,signal:signals(result,entry)});
  }
  return {...model,rows};
}

export function cleanReading(take,result){
  const fail=()=>{throw new StudioError('Save the complete local reading.')};
  const pack=auditionPack(take);
  if(!result||!Array.isArray(result.rows)||result.rows.length!==pack.length||
    ![result.provider,result.model,result.digest].every(v=>typeof v==='string'&&v.length>0&&v.length<=256&&v.isWellFormed()&&!/[\x00-\x1f]/u.test(v)))fail();
  const rows=result.rows.map((row,i)=>{
    const entry=pack[i];
    if(!row||Object.keys(row).length!==4||typeof row.reply!=='string'||!row.reply.trim()||!row.reply.isWellFormed()||
      row.reply.length>420||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(row.reply)||
      !['fallback','live'].includes(row.source)||!Number.isSafeInteger(row.ms)||row.ms<0||
      row.signal!==signals(row,entry)||row.source==='fallback'&&row.reply!==take.pair[entry.to].fallback)fail();
    return {reply:row.reply,ms:row.ms,source:row.source,signal:row.signal};
  });
  return {provider:result.provider,model:result.model,digest:result.digest,rows};
}

// A keyword is a reason to read the line, never a judgement of its meaning.
export function compareReadings(take){
  const [latest,earlier]=take.readings;
  if(!earlier)return null;
  const pack=auditionPack(take);
  const check=[],prior=latest.rows.map((row,i)=>{
    const last=earlier.rows[i],label=pack[i].label;
    if(row.source==='fallback'||(label==='Privacy'?row.signal==='found':row.signal==='absent'))
      check.push(label);
    return row.source!==last.source||row.reply!==last.reply?last.reply:null;
  });
  const sameModel=['provider','model','digest'].every(k=>latest[k]===earlier[k]);
  const duration=reading=>reading.rows.reduce((ms,r)=>ms+r.ms,0);
  return {sameModel,changes:prior.filter(Boolean).length,prior,check,
    before:duration(earlier),after:duration(latest)};
}
