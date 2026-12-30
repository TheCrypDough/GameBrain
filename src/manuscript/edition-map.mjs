import {StudioError} from '../studio-fields.mjs';
import {screenplaySources} from '../screenplay/store.mjs';
import {mappedChapters} from './chapter-map.mjs';

// Film boards and playable scenes retain their own histories. A script-only
// selection is also worth following, including a chosen script with newer work.
function addScript(chapter,row){
  const {decision,start,end,revision,sourceVersion}=row;
  let passage=chapter.passages.find(pin=>pin.decision===decision&&pin.start===start&&pin.end===end);
  if(!passage){
    passage={decision,start,end,revision,sourceVersion,boards:[],takes:[],
      active:decision===chapter.decision&&revision===chapter.source};
    chapter.passages.push(passage);
  }
  (passage.scripts??=[]).push(row);
}

export const views={all:'Book order',check:'Check source',script:'Screenplay',film:'Film boards',play:'Playable scenes'};
const pageSize=12;

function locateSelections(db,p,rows){
  const chapter=db.prepare('SELECT body FROM chapter_version WHERE project_id=? AND id=?');
  const groups=Map.groupBy(rows.flatMap(row=>row.passages),pin=>pin.revision);
  for(const [id,pins] of groups){
    const {body}=chapter.get(p,id);
    let i=0,line=1,column=1;
    for(const pin of pins.sort((a,b)=>a.start-b.start)){
      while(i<pin.start){
        if(body[i]==='\n'){line++;column=1;}
        else column++;
        i+=body.codePointAt(i)>0xffff?2:1;
      }
      Object.assign(pin,{line,column});
    }
  }
}

export function editionMap(db,p,query){
  const show=query.get('show')??'all',number=query.get('page')??'1',id=query.get('edition');
  if(!Object.hasOwn(views,show)||!/^[1-9]\d{0,6}$/u.test(number)||
    query.size!==1+Number(query.has('show'))+Number(query.has('page')))
    throw new StudioError('Choose one edition and a filter.');
  const edition=db.prepare('SELECT id,number,title,selection FROM book_edition WHERE project=? AND id=?').get(p,id);
  if(!edition)throw new StudioError('Choose a saved edition in this project.',404);
  // Start with identifiers and labels. Look up positions only for the page
  // in view. Chapter and script text stay out of the response.
  const order=db.prepare(`SELECT v.id,v.chapter,v.title,v.version FROM json_each(?) j
    JOIN chapter_version v ON v.project_id=? AND v.id=j.value ORDER BY j.key`).all(edition.selection,p);
  if(order.length!==JSON.parse(edition.selection).length)throw new StudioError('A chapter is unavailable.',409);
  const chapters=new Map(mappedChapters(db,p).map(row=>[row.chapter,row]));
  const included=new Set(order.map(row=>row.chapter));
  for(const script of screenplaySources(db,p)){
    if(included.has(script.chapter))addScript(chapters.get(script.chapter),script);
  }
  const all=order.map((book,i)=>{
    const row=chapters.get(book.chapter);
    const {passages}=row;
    const same=book.id===row.source;
    const check=!same||passages.some(pin=>!pin.active);
    const scripts=passages.reduce((n,pin)=>n+(pin.scripts?.length??0),0);
    return {...row,number:i+1,book,same,scripts,check,script:scripts>0,film:row.films>0,play:row.scenes>0};
  });
  const matches=key=>key==='all'?all:all.filter(row=>row[key]);
  const counts=Object.fromEntries(Object.keys(views).map(key=>[key,matches(key).length]));
  const page=Number(number),pages=Math.max(1,Math.ceil(counts[show]/pageSize));
  if(page>pages)throw new StudioError('Choose a page in this edition.');
  const rows=matches(show).slice((page-1)*pageSize,page*pageSize);
  locateSelections(db,p,rows);
  return {edition:{id,number:edition.number,title:edition.title},counts,show,page,pages,rows};

}
