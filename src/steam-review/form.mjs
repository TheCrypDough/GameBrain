// Shared by the editor and the signed Studio route. Only known fields persist.
export const modes={undecided:'Needs review',authored:'Made without generated content',internal:'Internal tools only',
  prepared:'AI-assisted · supplied to players',live:'AI-assisted · generated during play'};
export const labels={feeling:'How should it feel?',one:'First interaction',two:'Second interaction',three:'Third interaction',
  history:'Dated source or project snapshot',promise:'What does the store page promise?',assets:'Store art and trailer versions',
  appId:'Steam app ID',depotId:'Depot ID',packageId:'Package ID',buildId:'Build ID',branch:'Branch',manifest:'Depot manifest ID',
  guardrails:'Input and output safeguards',report:'How a player reports a problem',fallback:'Offline or over-limit behavior',
  users:'Daily players',limit:'Requests per player per day',price:'Cost per 1,000 requests in USD',budget:'Daily budget in USD',
  allow:'Planned demo files',exclude:'Keep out of the demo',inside:'Evidence for what is inside packed assets'};
export const fields={name:'Content or feature',origin:'Source or tool',rights:'Permission or license evidence',
  feature:'Where it appears',description:'Player-facing explanation'};
export const caps={allow:48000,exclude:1200,one:220,two:220,three:220,feeling:320,
  appId:10,depotId:10,packageId:10,buildId:10,branch:80,manifest:20,users:9,limit:6,price:14,budget:14};
export const attempts={clean:'Clean install and Steam launch',upgrade:'Update with an earlier save',
  promise:'Test the store promise',boundaries:'Check demo limits',runtime:'Test live safeguards and fallback'};
const keys=Object.keys;
function line(value='',cap=600){
  if(typeof value!=='string'||value.length>cap||/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value))throw Error('Check the length and characters of each entry.');
  return value.trim().replace(/\r\n?/g,'\n');
}
function known(row,fields,caps={}){
  if(!row||Array.isArray(row)||typeof row!=='object')throw Error('Use the Studio review form.');
  return Object.fromEntries(keys(fields).map(k=>[k,line(row[k],caps[k])]));
}
function choice(value,table){
  if(!Object.hasOwn(table,value)||typeof value!=='string')throw Error('Choose one of the listed options.');
  return value;
}
export function clean(input){
  const draft=known(input,labels,caps);
  draft.kind=choice(input.kind,{demo:true,full:true});
  draft.revision=line(input.revision,36);
  if(draft.revision&&!/^[a-f0-9-]{36}$/u.test(draft.revision))throw Error('Choose a revision of this game.');
  for(const key of ['appId','depotId','packageId','buildId']){
    const value=draft[key];
    if(value&&(!/^[1-9][0-9]*$/u.test(value)||Number(value)>4294967295))throw Error('Check '+labels[key]+'.');
  }
  if(draft.appId&&draft.appId===draft.depotId)throw Error('The app and depot need different IDs.');
  if(draft.manifest&&(!/^[1-9][0-9]*$/u.test(draft.manifest)||BigInt(draft.manifest)>0xffffffffffffffffn))
    throw Error('Enter a valid depot manifest ID.');
  if(draft.branch){
    if(!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,79}$/u.test(draft.branch))throw Error('Check the Steam branch name.');
    if(['public','none','default'].includes(draft.branch.toLowerCase()))draft.branch='public';
  }
  for(const key of ['price','users','budget','limit']){
    const pattern=['price','budget'].includes(key)?/^\d{1,8}(?:\.\d{1,5})?$/u:/^\d+$/u;
    if(draft[key]&&(!pattern.test(draft[key])||(['limit','users'].includes(key)&&!Number(draft[key]))))
      throw Error('Check '+labels[key]+'. Use digits and a decimal point for costs.');
  }
  if(!Array.isArray(input.items)||input.items.length>80)throw Error('Review up to 80 content groups in one pass.');
  draft.items=input.items.map(item=>({...known(item,fields),mode:choice(item.mode,modes)}));
  return draft;
}

const list=text=>[...new Set(text.split('\n').map(s=>s.trim()).filter(Boolean))];
export function compareDemo(draft,files){
  const included=new Set(list(draft.allow));
  const exclude=list(draft.exclude).map(s=>s.toLowerCase());
  const current=new Set(files.map(f=>f.path));
  const unplanned=[],blocked=[],packs=[];
  for(const name of current){
    if(!included.has(name))unplanned.push(name);
    if(exclude.some(s=>name.toLowerCase().includes(s)))blocked.push(name);
    if(/\.(?:pak|pck|exe|obb|apk|utoc|ucas|zip|bundle|assets|resS|data|bin|dat|wasm|dll)$/iu.test(name))packs.push(name);
  }
  return {unplanned,blocked,packs,missing:[...included].filter(name=>!current.has(name))};
}

// Arithmetic uses the creator's scenario. These figures never set a quota.
export function estimate(draft){
  if(!['limit','users','price','budget'].every(k=>draft[k]))return null;
  const requests=Number(draft.limit)*Number(draft.users);
  const units=text=>BigInt(text.split('.')[0])*100000n+BigInt((text.split('.')[1]??'').padEnd(5,'0'));
  const scaled=BigInt(requests)*units(draft.price);
  const cents=(scaled+999999n)/1000000n;
  return {requests,cost:(cents/100n)+'.'+String(cents%100n).padStart(2,'0'),over:scaled>units(draft.budget)*1000n};
}

export function survey(draft){
  const prepared=[],live=[],questions=[];
  if(!draft.items.length)questions.push('List what a player sees or hears, including translations.');
  for(const [i,item] of draft.items.entries()){
    const n='Item '+(i+1);
    if(!item.name||item.mode==='undecided')questions.push(n+' · Identify the work and how it was made.');
    if(!item.origin)questions.push(n+' · Record the source or tool.');
    if(!['internal','undecided'].includes(item.mode)&&(!item.feature||!item.rights))
      questions.push(n+' · Identify its use and keep permission evidence.');
    if(item.mode==='prepared'||item.mode==='live'){
      const lines=item.mode==='prepared'?prepared:live;
      lines.push(item.description||'[Description needed]');
      if(!item.description)questions.push(n+' · Explain the use in words a player could read.');
    }
  }
  let cost=null;
  if(live.length){
    if(!draft.guardrails)questions.push('Describe how live requests and responses are checked.');
    if(!draft.report||!draft.fallback)questions.push('Plan a report route and a fallback if generation stops.');
    cost=estimate(draft);
    if(!cost)questions.push('Estimate your busiest day with a per-player limit and a spending cap.');
    else if(cost.over)questions.push('The modeled cost exceeds the daily budget.');
  }
  return {live,prepared,questions,cost};
}

export function tests(draft){
  return ['clean','upgrade','promise',...(draft.kind==='demo'?['boundaries']:[]),
    ...(draft.items.some(v=>v.mode==='live')?['runtime']:[])];
}
export function observations(draft,input){
  if(!input||Array.isArray(input)||typeof input!=='object')throw Error('Choose an observation.');
  const type=choice(input.type,attempts);
  if(!tests(draft).includes(type))throw Error('Choose a check for this draft.');
  const outcome=choice(input.outcome,{pass:true,fail:true,blocked:true});
  const note=line(input.note,1200);
  if(!note)throw Error('Record what you actually tried and observed.');
  return {type,outcome,note};
}
