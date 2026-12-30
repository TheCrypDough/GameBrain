import {StudioError} from '../studio-fields.mjs';
import {formats,startsThread} from './promises.mjs';
import {maxCharacters,maxChapters} from './reading-copy.mjs';

const excluded=new Set(('the and you that was were have had did does will would could should their there here '+
  'they them has this what when where which who whose why how can are was she him her his from into for '+
  'with our your but all any one two only more than not now out about upon went has been its just said asks asked').split(' '));
const normalize=word=>word.normalize('NFKC').toLowerCase();
const terms=text=>text.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu)??[];
const split=new Intl.Segmenter('und',{granularity:'sentence'});
const sample=10;
function invalid(){throw new StudioError('Choose a saved chapter or outline and check the search fields.');}

function keywords(typed,focus,words){
  const found=new Map();
  for(const term of terms(typed||[focus.name,focus.guidance,words].join(' '))){
    const key=normalize(term);
    if(key.length>48||found.has(key))continue;
    if(!typed&&(excluded.has(key)||key.length<3&&/^[a-z]+$/u.test(key)))continue;
    found.set(key,term);
    if(!typed&&found.size===18)break;
  }
  return found;
}

// Sentence positions stay in the original UTF-16 string. Normalizing the
// searchable words must never change the offsets in a cited passage.
function* sentences(body){
  let line=0;
  for(const row of body.matchAll(/[^\n]+|\n/gu)){
    if(row[0]==='\n'){line++;continue;}
    for(const {segment,index} of split.segment(row[0])){
      const text=segment.trim();
      if(!text)continue;
      const start=row.index+index+segment.indexOf(text);
      yield {start,end:start+text.length,text,line:line+1};
    }
  }
}

function relative(focus,order,id,step,start,end){
  if(!focus?.revision)return '';
  if(focus.revision===id)return end<=focus.start?'Earlier in this chapter':start>=focus.end?'Later in this chapter':'Source';
  const before=order.get(focus.revision);
  if(!before||!step)return '';
  return before<step?'Later in this outline':'Earlier in this outline';
}

function locations(db,book,p,source){
  const catalog=book.catalog(p),versions=book.outlines.shelf(p);
  const current=new Set(catalog.map(group=>group[0].id));
  const approved=new Set(db.prepare(`SELECT d.revision FROM chapter_decision d JOIN chapter_version v ON v.id=d.revision
    WHERE v.project_id=? AND d.action='approve' AND d.rowid=(
      SELECT max(rowid) FROM chapter_decision WHERE chapter=d.chapter)`).all(p).map(d=>d.revision));
  const labels=new Map(catalog.flat().map(row=>[row.id,{...row,approved:approved.has(row.id),latest:current.has(row.id)}]));
  const order=new Map();
  let ids;
  if(source==='latest')ids=[...current];
  else if(source==='approved')ids=[...approved];
  else if(source.startsWith('outline.')){
    const plan=book.outlines.open(p,source.slice(8));
    plan.steps.forEach((row,i)=>{if(row.revision)order.set(row.revision,i+1);});
    ids=[...order.keys()];
  }else if(source.startsWith('chapter.')&&labels.has(source.slice(8)))ids=[source.slice(8)];
  else invalid();
  return {catalog,versions,labels,order,ids};
}

export function lookInStory(db,p,book,{look,pick=null,source='latest',medium='all',words='',page='1'}){
  const finding=look==='answers';
  if(!finding&&look!=='questions'||finding!==(pick!==null)||typeof source!=='string'||
    medium!=='all'&&!formats.includes(medium)||typeof page!=='string'||!/^[1-9]\d{0,6}$/u.test(page)||
    typeof words!=='string'||words.length>120||!words.isWellFormed()||/[\x00-\x1f\x7f]/u.test(words)||(!finding&&words))invalid();
  const {active,items}=book.continuity.desk(p,null);
  const focus=finding&&active.find(x=>x.pick===pick);
  if(finding&&(!focus||!startsThread(focus)||focus.issue))
    throw new StudioError('The earlier selection changed. Open Questions and payoffs to choose it again.',409);
  if(focus&&focus.medium!=='all'&&medium!==focus.medium)invalid();
  const {catalog,versions,labels,order,ids}=locations(db,book,p,source);
  const read=db.prepare('SELECT body FROM chapter_version WHERE project_id=? AND id=?');
  const excerpt=focus?.revision?read.get(p,focus.revision).body.slice(focus.start,focus.end):'';
  const typed=words.trim();
  const dictionary=focus?keywords(typed,focus,excerpt):new Map();
  const linked=Map.groupBy([...active,...items.filter(x=>x.used?.id!==x.id)]
    .filter(x=>x.revision&&(finding?x.follows===pick&&x.kind==='payoff':startsThread(x))),x=>x.revision);
  const hits=[],skip=(Number(page)-1)*sample;
  let total=0,characters=0,checked=0;
  for(const id of ids){
    if(checked===maxChapters)break;
    const {body}=read.get(p,id);
    if(characters+body.length>maxCharacters)break;
    characters+=body.length;
    checked++;
    const step=order.get(id);
    for(const {text,start,end,line} of sentences(body)){
      const relation=relative(focus,order,id,step,start,end);
      if(relation==='Source')continue;
      const matches=finding?[...new Set(terms(text).map(normalize).filter(x=>dictionary.has(x)))]:[];
      if(finding?!matches.length:!/[?？؟]/u.test(text))continue;
      if(total++<skip||hits.length>=sample)continue;
      const refs=(linked.get(id)??[]).filter(x=>x.start<end&&x.end>start)
        .map(x=>({id:x.id,name:x.name,medium:x.medium,status:x.issue?'Check again':x.pick?'In use':'Draft'}));
      hits.push({...labels.get(id),start,end,line,step,relation,text,refs,found:matches.map(x=>dictionary.get(x))});
    }
  }
  return {look,pick,source,medium,words:typed,page:Number(page),total,offset:skip,pages:Math.ceil(total/sample),checked,
    available:ids.length,catalog,versions,hits,terms:[...dictionary.values()],
    focus:focus?{id:focus.id,name:focus.name,medium:focus.medium,guidance:focus.guidance,excerpt}:null};
}
