import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {compareOrder} from './outline-order.mjs';
import {readingCopy,verifyCopy} from './reading-copy.mjs';

// Pin the immutable revisions rather than duplicating the author's text or
// carrying private chapter and outline notes into a reader's file.
export const bookEditionSchema=`
  CREATE TABLE IF NOT EXISTS book_edition (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    number INTEGER NOT NULL CHECK(number>0), title TEXT NOT NULL,
    byline TEXT NOT NULL, language TEXT NOT NULL, selection TEXT NOT NULL,
    review TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(project,number), UNIQUE(project,review)
  ) STRICT;
  PRAGMA user_version=255;
`;

export function createBookEditions(db,write,book){
  const list=db.prepare(`SELECT id,number,title,created,language,
      json_array_length(selection) AS count
    FROM book_edition WHERE project=? ORDER BY number DESC`);
  const one=db.prepare('SELECT * FROM book_edition WHERE project=? AND id=?');
  const existing=db.prepare('SELECT id,number FROM book_edition WHERE project=? AND review=?');
  function fetch(p,id){
    const row=typeof id==='string'&&one.get(p,id);
    if(!row)throw new StudioError('Choose a saved edition in this project.',404);
    return row;
  }
  function keep(p,input){
    return write(()=>{
      const copy=readingCopy(book,p,input);
      verifyCopy(copy,input.review);
      const prior=existing.get(p,copy.review);
      if(prior)return prior.id;
      const {title,byline,language,review}=copy;
      const selection=JSON.stringify(copy.chapters.map(c=>c.id));
      const id=randomUUID();
      db.prepare(`INSERT INTO book_edition(id,project,number,title,byline,language,selection,review,created)
        VALUES (?,?,(SELECT coalesce(max(number),0)+1 FROM book_edition WHERE project=?),?,?,?,?,?,?)`)
        .run(id,p,p,title,byline,language,selection,review,new Date().toISOString());
      return id;
    });
  }
  function open(p,id,against=null){
    const row=fetch(p,id);
    if(against===id)throw new StudioError('Choose two different editions.');
    const prior=against===null?null:fetch(p,against);
    const copy=readingCopy(book,p,row);
    verifyCopy(copy,row.review);
    const catalog=book.catalog(p);
    const chapters=new Map(catalog.flatMap(group=>group.map(item=>[item.id,{...item,latest:group[0]}])));
    function steps(saved){
      return JSON.parse(saved.selection).map(revision=>{
        const item=chapters.get(revision);
        if(!item)throw new StudioError('This chapter is unavailable in this project.',409);
        return {key:item.chapter,revision,version:item.version,title:item.title};
      });
    }
    const current=steps(row);
    const other=prior&&compareOrder(current,steps(prior),catalog);
    const entries=current.map(step=>{
      const {latest}=chapters.get(step.revision);
      return {latest:latest.id===step.revision?null:latest,...other?.changes.get(step.key)};
    });
    const changed=prior?['title','byline','language'].filter(k=>row[k]!==prior[k]):[];
    return {copy,edition:{id,number:row.number,created:row.created,entries,
      against:prior&&{id:prior.id,number:prior.number,changed,omitted:other.omitted}}};
  }
  return {keep,open,list:p=>list.all(p),saved:(p,review)=>existing.get(p,review)};
}
