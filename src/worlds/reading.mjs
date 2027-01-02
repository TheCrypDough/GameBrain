import {StudioError,required} from '../studio-fields.mjs';

export const readingSchema=`
  CREATE TABLE IF NOT EXISTS world_reading (
    world TEXT NOT NULL, number INTEGER NOT NULL,
    edition TEXT NOT NULL REFERENCES book_edition(id),
    revision TEXT NOT NULL REFERENCES chapter_version(id),
    heading TEXT NOT NULL, credit TEXT NOT NULL,
    language TEXT NOT NULL, direction TEXT NOT NULL,
    passage TEXT NOT NULL, PRIMARY KEY(world,number),
    FOREIGN KEY(world,number) REFERENCES story_world_version(world,number)
  ) STRICT;
  PRAGMA user_version=282;
`;

export const passageLimit=4000;
function line(raw,label){
  const value=required(raw,label,120);
  if(!value.isWellFormed()||/[\x00-\x1f\x7f]/u.test(value))throw new StudioError('Use one line for '+label+'.');
  return value;
}

export function worldReadings(db,book){
  const editions=`SELECT b.id,b.title,b.number,b.project FROM book_edition b
    JOIN project p ON p.id=b.project JOIN creator_profile c ON p.creator=c.name WHERE c.id=?`;
  const list=db.prepare(editions+' ORDER BY b.created DESC,b.id');
  const find=db.prepare(editions+' AND b.id=?');
  const insert=db.prepare(`INSERT INTO world_reading(world,number,edition,revision,heading,credit,language,direction,passage)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  const carry=db.prepare(`INSERT INTO world_reading(world,number,edition,revision,heading,credit,language,direction,passage)
    SELECT world,?,edition,revision,heading,credit,language,direction,passage FROM world_reading WHERE world=? AND number=?`);
  // Public pages may project only this exact, separately approved selection.
  // Never reopen the manuscript for a visitor, even if a newer version exists.
  const excerpt=db.prepare('SELECT heading,credit,language,direction,passage FROM world_reading WHERE world=? AND number=?');
  const attached=db.prepare('SELECT edition,revision FROM world_reading WHERE world=? AND number=?');
  function choose(creator,edition,revision){
    const row=typeof edition==='string'&&find.get(creator,edition);
    if(!row)throw new StudioError('Choose an edition saved under this creator.',404);
    const {copy}=book.editions.open(row.project,edition);
    const chapter=copy.chapters.find(x=>x.id===revision);
    if(revision!==null&&!chapter)throw new StudioError('Choose a chapter from this edition.',404);
    return {edition:row,copy,chapter};
  }
  function add(creator,id,number,input){
    const {chapter,copy}=choose(creator,input.edition,input.revision);
    const heading=line(input.heading,'the reading title'),credit=input.credit?.trim()?line(input.credit,'the credit'):'';
    const passage=required(typeof input.passage==='string'?input.passage.replaceAll('\r\n','\n'):null,'Passage',passageLimit);
    if(!chapter||!passage.isWellFormed()||!chapter.body.replaceAll('\r\n','\n').includes(passage))
      throw new StudioError('Use an exact passage from the selected chapter. Keep the original punctuation and spacing.');
    insert.run(id,number,input.edition,input.revision,heading,credit,copy.language,copy.direction,passage);
  }
  return {
    source:(id,number)=>attached.get(id,number),
    read:(id,number)=>excerpt.get(id,number),
    browse(creator,edition,revision){
      return edition===null?{shelf:list.all(creator)}:choose(creator,edition,revision);
    },
    keep(creator,id,number,input){
      if(input.intent==='attach')add(creator,id,number,input);
      else if(input.intent!=='remove'&&number>1)carry.run(number,id,number-1);
    }
  };
}
