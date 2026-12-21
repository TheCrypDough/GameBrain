import { randomUUID,createHash } from 'node:crypto';
import { limitedBody,providerJson } from '../provider-http.mjs';
import { rasterImageTypes } from '../raster-image.mjs';
import { StudioError } from '../studio-fields.mjs';
import { coordinates,oneLine } from './location.mjs';
import { formats,details,plain,photoEntry } from './commons.mjs';

const dataHost='https://www.wikidata.org/w/api.php?',photosHost='https://commons.wikimedia.org/w/api.php?';
const userAgent='GameBrainStudio/1.0 (https://github.com/TheCrypDough/GameBrain) Node/'+process.versions.node;
const lost=()=>new StudioError('Choose a current search result in this place. Run the search again if needed.',409);
const changed=()=>new StudioError('The file or its credit changed. Search again and review the current version.',409);
const retry=()=>new StudioError('Wikimedia could not complete this request. Check your connection and retry later.',502);
const keyword=text=>{
  const phrase=oneLine(text,'Search',110).replace(/[^\p{L}\p{M}\p{N} .,'’&-]/gu,' ').replace(/\s+/gu,' ').trim();
  if(!/[\p{L}\p{N}]/u.test(phrase))throw new StudioError('Search for a place by name.');
  return phrase;
};
const pages=data=>Array.isArray(data?.query?.pages)?data.query.pages
  .slice(0,16).sort((a,b)=>(a?.index??0)-(b?.index??0)):[];

// A ticket identifies an inspected result for one project or one saved place.
// URL parameters from the browser never become fetch targets.
export function createPlaceSearch({request=fetch,clock=Date.now}={}){
  const tokens=new Map();
  function remember(scope,kind,record){
    const now=clock();
    for(const [key,v] of tokens)if(v.until<now)tokens.delete(key);
    while(tokens.size>=320)tokens.delete(tokens.keys().next().value);
    const key=randomUUID();
    tokens.set(key,{scope,kind,record,until:now+20*60*1000});
    return key;
  }
  function entry(scope,kind,key){
    const data=tokens.get(key);
    if(!data||data.scope!==scope||data.kind!==kind||data.until<clock())throw lost();
    return data.record;
  }

  let chain=Promise.resolve(),pending=0,blocked=0;
  const times=[];
  function read(url,accept='application/json',limit=1024*1024){
    if(pending>=20)throw new StudioError('Finish the current search first.',429);
    pending++;
    const job=chain.then(async()=>{
      const now=clock();
      while(times.length&&times[0]<=now-60000)times.shift();
      if(now<blocked||times.length>=48)throw new StudioError('Let the search rest for a minute, then try again.',429);
      times.push(now);
      try{
        const r=await request(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(16000),
          headers:{'User-Agent':userAgent,Accept:accept}});
        const type=r.headers.get('content-type')?.split(';')[0]?.toLowerCase();
        if(!r.ok||!r.body||!(accept==='image/*'?Object.hasOwn(formats,type):type===accept)||
          Number(r.headers.get('content-length'))>limit){
          await r.body?.cancel();
          if(r.status===429||r.status===503){
            const after=Number(r.headers.get('retry-after'));
            blocked=clock()+1000*(Number.isFinite(after)?Math.max(60,after):60);
          }
          throw retry();
        }
        if(accept==='application/json'){
          const data=await providerJson(r.body,'Wikimedia',limit);
          if(data?.error||!data)throw retry();
          return data;
        }
        const parts=[];
        for await(const part of limitedBody(r.body,limit,'Wikimedia'))parts.push(part);
        const bytes=Buffer.concat(parts);
        if(!rasterImageTypes.get(type)?.(bytes))throw retry();
        return {type,bytes};
      }catch{throw retry();}
    }).finally(()=>{pending--;});
    chain=job.then(()=>{},()=>{});
    return job;
  }
  const api=(host,params)=>read(host+new URLSearchParams({format:'json',formatversion:2,action:'query',...params}));
  async function lookup(p,words){
    const data=await api(dataHost,{generator:'search',gsrsearch:keyword(words)+' haswbstatement:P625',
      gsrnamespace:0,gsrlimit:8,prop:'entityterms',wbetterms:'label|description',uselang:'en'});
    return pages(data).flatMap(row=>{
      const qid=row?.title,name=plain(row?.entityterms?.label?.[0],96);
      if(!name||!/^Q[1-9]\d{0,12}$/u.test(qid))return [];
      const match={qid,name,description:plain(row.entityterms.description?.[0])};
      return [{...match,token:remember(p,'match',match)}];
    });
  }
  async function resolve(p,token){
    const match=entry(p,'match',token);
    const data=await api(dataHost,{action:'wbgetclaims',entity:match.qid,property:'P625'});
    const claims=data?.claims?.P625;
    for(const rank of ['preferred','normal'])for(const item of Array.isArray(claims)?claims:[]){
      const pos=item?.mainsnak?.datavalue?.value;
      if(item?.rank!==rank||!/^https?:\/\/www\.wikidata\.org\/entity\/Q2$/u.test(pos?.globe))continue;
      if(![pos.latitude,pos.longitude].every(Number.isFinite))continue;
      const record={...match,...coordinates(pos)};
      return {...record,token:remember(p,'point',record)};
    }
    throw new StudioError('This result has no current Earth coordinate. Choose a different result or enter your own point.',422);
  }
  async function photos(site,point,{mode,radius,words}){
    const fields={...details};
    if(mode==='near'){
      if(![100,350,1000,5000].includes(Number(radius)))throw new StudioError('Choose a search radius.');
      const {latitude,longitude}=coordinates(point);
      Object.assign(fields,{generator:'geosearch',ggsnamespace:6,ggscoord:latitude+'|'+longitude,
        ggsradius:Number(radius),ggslimit:12});
    }else if(mode==='words'){
      Object.assign(fields,{generator:'search',gsrsearch:keyword(words),gsrnamespace:6,gsrlimit:12});
    }else throw new StudioError('Choose a photo search.');
    const data=await api(photosHost,fields);
    return pages(data).map(photoEntry).filter(Boolean).map(file=>({
      ...file.publicData,token:remember(site,'photo',file)
    }));
  }
  async function preview(site,token){
    const {thumbnail}=entry(site,'photo',token);
    if(!thumbnail)throw lost();
    return read(thumbnail,'image/*',1024*1024);
  }
  async function collect(site,token){
    const old=entry(site,'photo',token);
    if(!old.publicData.importable)throw lost();
    const data=await api(photosHost,{...details,pageids:old.publicData.pageId});
    const fresh=photoEntry(pages(data)[0]);
    if(!fresh||fresh.original!==old.original||JSON.stringify(fresh.publicData)!==JSON.stringify(old.publicData))
      throw changed();
    const info=fresh.publicData;
    const {bytes,type}=await read(fresh.original,info.mime,info.size);
    if(bytes.length!==info.size||type!==info.mime||createHash('sha1').update(bytes).digest('hex')!==info.sha1)
      throw changed();
    entry(site,'photo',token);
    return {bytes,filename:'commons-'+info.pageId+'.'+formats[type],info};
  }
  return {lookup,resolve,point:(p,token)=>entry(p,'point',token),photos,preview,collect};
}
