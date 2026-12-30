import {StudioError} from '../studio-fields.mjs';
import {sceneFields} from '../story-lab/scene.mjs';
import {kinds,media} from './continuity.mjs';

// The author's search is rebuilt on each submission. No mirrored prose,
// query history, persistent index or searchable private notes. Keep offsets
// in the original string so repeated words and emoji reopen the correct span.
export const sources={
  chapter:'Chapters',outline:'Outlines',continuity:'Continuity',
  bible:'Story bible',script:'Screenplays',film:'Film boards',game:'Playable scenes'
};
const sampleSize=3,pageSize=16;
const reading=['prose','actor','want','pov','voice','turn','bridge','theme','opening','picture','sound',
  'clue','line','reminder','echo','left','leftReply','leftValue','leftLater','right','rightReply','rightValue','rightLater'];

function* chapters(db,p,history){
  const rows=db.prepare(`SELECT v.id,v.version,v.title,v.body,d.revision AS accepted,
    NOT EXISTS(SELECT 1 FROM chapter_version n WHERE n.chapter=v.chapter AND n.version>v.version) AS latest
    FROM chapter_version v LEFT JOIN chapter_decision d ON d.chapter=v.chapter AND d.action='approve'
      AND d.rowid=(SELECT max(rowid) FROM chapter_decision WHERE chapter=v.chapter)
    WHERE v.project_id=? AND (? OR latest OR v.id=d.revision) ORDER BY v.rowid DESC`);
  for(const r of rows.iterate(p,+history)){
    const href='/manuscript/'+r.id;
    const state=r.id===r.accepted?'Approved source':r.latest?'Latest draft':'Earlier draft';
    const item={title:r.title,version:r.version,state,href};
    yield {...item,label:'Chapter title',text:r.title};
    yield {...item,label:'Passage',text:r.body,passage:true};
  }
}
function* outlines(db,p,history){
  const rows=db.prepare(`SELECT id,title,medium,version,steps,
    NOT EXISTS(SELECT 1 FROM story_outline n WHERE n.thread=o.thread AND n.version>o.version) AS latest
    FROM story_outline o WHERE project=? AND (? OR latest) ORDER BY o.rowid DESC`);
  for(const r of rows.iterate(p,+history)){
    const href='/manuscript/outlines?plan='+r.id;
    const item={title:r.title,version:r.version,state:media[r.medium]+(r.latest?' · Latest':' · Earlier')};
    yield {...item,label:'Outline title',text:r.title,href};
    for(const [index,beat] of JSON.parse(r.steps).entries()){
      const row={...item,href:href+'#beat-'+beat.key,label:'Beat '+(index+1)};
      yield {...row,text:beat.title};
      yield {...row,text:beat.detail};
    }
  }
}
function* references(db,p,history,selections){
  const selected=selections();
  const rows=db.prepare(`SELECT id,name,guidance,version,medium,kind,
    NOT EXISTS(SELECT 1 FROM writing_reference n WHERE n.thread=r.thread AND n.version>r.version) AS latest
    FROM writing_reference r WHERE project=? ORDER BY r.rowid DESC`);
  for(const r of rows.iterate(p)){
    if(!history&&!r.latest&&!selected.has(r.id))continue;
    const status=selected.get(r.id)??(r.latest?'Draft':'Earlier version');
    const item={title:r.name,version:r.version,href:'/manuscript/continuity?ref='+r.id+'#reference',
      state:media[r.medium]+' · '+status,label:kinds[r.kind][0]};
    yield {...item,text:r.name};
    yield {...item,text:r.guidance};
  }
}
function* facts(db,p,history){
  const rows=db.prepare(`SELECT c.version,c.entry_id,d.title,d.direction,
    EXISTS(SELECT 1 FROM project_decision n WHERE n.supersedes=d.id) AS replaced,
    NOT EXISTS(SELECT 1 FROM story_bible_change n WHERE n.project_id=c.project_id
      AND n.entry_id=c.entry_id AND n.version>c.version) AS latest
    FROM story_bible_change c JOIN project_decision d ON d.project_id=c.project_id AND c.decision_id=d.id
    WHERE c.project_id=? AND c.action='keep' AND (? OR latest) ORDER BY c.version DESC`);
  for(const r of rows.iterate(p,+history)){
    const item={title:r.title,version:r.version,href:'/bible?v='+r.version+'#fact-'+r.entry_id,
      state:!r.latest?'Earlier fact':r.replaced?'Decision changed':'Recorded fact'};
    yield {...item,text:r.title,label:'Fact title'};
    yield {...item,text:r.direction,label:'Direction'};
  }
}
function* scripts(db,p,history){
  const rows=db.prepare(`SELECT r.id,r.title,r.version,s.key,s.heading,s.body,s.position,
    NOT EXISTS(SELECT 1 FROM screenplay_revision n WHERE n.thread=r.thread AND n.version>r.version) AS latest,
    EXISTS(SELECT 1 FROM screenplay_decision d WHERE d.revision=r.id AND d.action='use'
      AND d.rowid=(SELECT max(rowid) FROM screenplay_decision WHERE thread=r.thread)) AS chosen
    FROM screenplay_revision r JOIN screenplay_scene s ON s.revision=r.id
    WHERE r.project=? AND (? OR latest OR chosen) ORDER BY r.rowid DESC,s.position`);
  for(const r of rows.iterate(p,+history)){
    const href='/manuscript/screenplays?script='+r.id;
    const item={title:r.title,version:r.version,state:r.chosen?'Production version':r.latest?'Latest draft':'Earlier draft'};
    if(!r.position)yield {...item,href,text:r.title,label:'Script title'};
    const hit={...item,href:href+'#scene-'+r.key,label:'Scene '+(r.position+1)};
    yield {...hit,text:r.heading};
    yield {...hit,text:r.body};
  }
}
function* films(db,p,history){
  const rows=db.prepare(`SELECT b.id,s.version,s.content,
    NOT EXISTS(SELECT 1 FROM storyboard_version n WHERE n.storyboard_id=b.id AND n.version>s.version) AS latest
    FROM storyboard b JOIN storyboard_version s ON b.id=s.storyboard_id
    WHERE b.project_id=? AND (? OR latest) ORDER BY s.saved_at DESC,b.rowid DESC,s.version DESC`);
  for(const r of rows.iterate(p,+history)){
    const board=JSON.parse(r.content),href='/content/storyboards/'+r.id+'/'+r.version;
    const item={title:board.title,version:r.version,state:r.latest?'Latest board':'Earlier board'};
    yield {...item,href,label:'Sequence title',text:board.title};
    yield {...item,href,label:'Intent',text:board.intent};
    for(const [i,shot] of board.shots.entries()){
      const line={...item,href:href+'#shot-'+shot.id};
      for(const [key,name] of [['title','Name'],['picture','Picture'],['notes','Sound or transition']])
        yield {...line,label:'Shot '+(i+1)+' · '+name,text:shot[key]};
    }
  }
}
function* scenes(db,p,history){
  const rows=db.prepare(`SELECT id,version,content,
    NOT EXISTS(SELECT 1 FROM beat_take n WHERE n.story=t.story AND n.version>t.version) AS latest
    FROM beat_take t WHERE project_id=? AND (? OR latest) ORDER BY t.rowid DESC`);
  for(const r of rows.iterate(p,+history)){
    const scene=JSON.parse(r.content),href='/story-lab/'+r.id;
    const item={title:scene.title,version:r.version,state:r.latest?'Latest take':'Earlier take'};
    yield {...item,href,label:'Scene title',text:scene.title};
    for(const key of reading){
      const path=key.startsWith('left')?'Path A · ':key.startsWith('right')?'Path B · ':'';
      yield {...item,href:href+'#scene-'+key,text:scene[key],label:path+sceneFields[key][0]};
    }
  }
}
const read={chapter:chapters,outline:outlines,continuity:references,bible:facts,script:scripts,film:films,game:scenes};

function fragment({title,version,state,href,text,label,passage},match){
  const start=match.index,end=start+match[0].length;
  let a=Math.max(0,start-62),b=Math.min(text.length,end+78);
  if(a&&/[\udc00-\udfff]/u.test(text[a]))a--;
  if(b<text.length&&/[\ud800-\udbff]/u.test(text[b-1]))b++;
  return {title,version,state,label,href:passage?href+'#words-'+start+'-'+end:href,
    before:(a?'…':'')+text.slice(a,start),match:match[0],after:text.slice(end,b)+(b<text.length?'…':'')};
}

export function searchStory(db,p,selections,fields){
  const {q,scope,archive,page:raw}=fields;
  if(typeof q!=='string'||q.length>100||!q.trim()||!q.isWellFormed()||/[\x00-\x1f\x7f]/u.test(q)||
     typeof scope!=='string'||!(Object.hasOwn(sources,scope)||scope==='all')||
     ![undefined,'include'].includes(archive)||typeof raw!=='string'||!(/^[1-9]\d{0,7}$/u.test(raw))||
     scope==='all'&&raw!=='1')throw new StudioError('Enter a short phrase and choose a story source.');
  const term=q.trim(),page=Number(raw),history=archive==='include',all=scope==='all';
  const re=new RegExp(RegExp.escape(term),'giu');
  const groups=[];
  let total=0;
  for(const kind of all?Object.keys(sources):[scope]){
    const skip=(page-1)*pageSize,limit=all?sampleSize:pageSize;
    const hits=[];
    let count=0;
    for(const entry of read[kind](db,p,history,selections)){
      if(!entry.text)continue;
      for(const match of entry.text.matchAll(re)){
        if(count>=skip&&hits.length<limit)hits.push(fragment(entry,match));
        count++;
      }
    }
    total+=count;
    if(count)groups.push({kind,count,hits});
  }
  return {term,scope,history,groups,total,page,pages:Math.ceil(total/pageSize)};
}
