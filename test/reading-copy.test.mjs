import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {promisify} from 'node:util';
import {text} from 'node:stream/consumers';
import yauzl from 'yauzl';
import {openStudio} from '../src/studio-store.mjs';
import {readingCopy,verifyCopy} from '../src/manuscript/reading-copy.mjs';
import {epub,readingHtml} from '../src/manuscript/formats.mjs';

const status=n=>e=>e.status===n;
const chapter=(title,body,parent=null)=>({id:uuid(),parent,title,body});
const base={title:'Long <Evening> & "Rae"',byline:'A & B',language:'en-us'};
function example(t){
  const studio=openStudio(':memory:');
  t.after(()=>studio.close());
  const info={title:'Closed files',creator:'Real name',media:'game',description:'The private pitch.'};
  const book=studio.manuscript,p=studio.createProject(info),q=studio.createProject(info);
  const one=book.save(p,chapter('Arrival','First line\nSecond line\n\n  Keep the indent.'));
  const other=book.save(q,chapter('Elsewhere','Another project'));
  const draft=book.save(p,chapter('Replacement','Newer draft',one.id));
  const two=book.save(p,chapter('The pier & moon','“À bord” 🌒 </p><script>alert(1)</script>'));
  const form={...base,selection:JSON.stringify([two.id,one.id])};
  return {p,q,book,one,two,other,draft,form};
}

test('a private reading copy pins only one exact draft of each selected chapter in reading order',t=>{
  const {book,p,q,one,two,other,draft,form}=example(t);
  const catalog=book.catalog(p);
  assert.deepEqual(catalog.map(group=>group.map(row=>row.id)),[[draft.id,one.id],[two.id]]);
  assert.ok(catalog.flat().every(v=>!Object.hasOwn(v,'body')));
  const copy=readingCopy(book,p,form);
  assert.deepEqual(copy.chapters.map(v=>[v.id,v.version,v.body]),[[two.id,1,two.body],[one.id,1,one.body]]);
  assert.equal(copy.language,'en-US');
  assert.equal(copy.byline,base.byline);
  assert.equal(copy.direction,'ltr');
  assert.equal(readingCopy(book,p,{...form,language:'ar',byline:''}).direction,'rtl');
  book.save(p,chapter('Later','After review',two.id));
  assert.deepEqual(readingCopy(book,p,form),copy);
  verifyCopy(copy,copy.review);
  for(const changed of [{title:'A new title'},{byline:''},{language:'fr'},
    {selection:JSON.stringify([one.id,two.id])},{selection:JSON.stringify([two.id,draft.id])}])
    assert.throws(()=>verifyCopy(readingCopy(book,p,{...form,...changed}),copy.review),status(409));
  assert.throws(()=>verifyCopy(copy,null),status(409));
  assert.throws(()=>readingCopy(book,q,form),status(404));
  assert.throws(()=>readingCopy(book,p,{...form,selection:JSON.stringify([one.id,other.id])}),status(404));
  assert.equal(book.open(p,one.id).accepted,null);
});

test('malformed, duplicate, excessive and unprintable selections fail before any export',t=>{
  const {book,p,form,one,draft}=example(t);
  for(const selection of ['null','[]','{}','bad','[{}]',JSON.stringify([one.id,one.id]),
    JSON.stringify([draft.id,one.id]),JSON.stringify(Array(301).fill(one.id))])
    assert.throws(()=>readingCopy(book,p,{...form,selection}),status(400));
  for(const changed of [{title:' '},{title:'x'.repeat(161)},{byline:'a\nb'},{title:'\uffff'},
    {byline:'\u0000'},{language:'???'},{language:'en_US'},{language:''}])
    assert.throws(()=>readingCopy(book,p,{...form,...changed}),status(400));
  const bad=book.save(p,chapter('Unprintable','Prose \ufffe'));
  assert.throws(()=>readingCopy(book,p,{...form,selection:JSON.stringify([bad.id])}),status(400));
  const many=Array.from({length:51},()=>book.save(p,chapter('Long','a'.repeat(60000))).id);
  assert.throws(()=>readingCopy(book,p,{...form,selection:JSON.stringify(many)}),status(400));
});

async function unzip(bytes){
  const files=new Map();
  const archive=await yauzl.fromBufferPromise(bytes,{strictFileNames:true});
  try{
    for await(const item of archive.eachEntry()){
      assert.ok(!files.has(item.fileName));
      const stream=await promisify(archive.openReadStream.bind(archive))(item);
      files.set(item.fileName,await text(stream));
    }
  }finally{archive.close()}
  return files;
}

test('EPUB begins with uncompressed mimetype, then a local book navigable in the exact reviewed order',async t=>{
  const {book,p,form,one,two,draft}=example(t);
  const copy=readingCopy(book,p,form),bytes=await epub(copy);
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt16LE(8),0);
  assert.equal(bytes.readUInt16LE(28),0);
  assert.equal(bytes.subarray(30,58).toString(),'mimetypeapplication/epub+zip');
  const files=await unzip(bytes);
  assert.deepEqual([...files.keys()],['mimetype','META-INF/container.xml','EPUB/book.opf','EPUB/page.css',
    'EPUB/title.xhtml','EPUB/nav.xhtml','EPUB/ch1.xhtml','EPUB/ch2.xhtml']);
  assert.match(files.get('META-INF/container.xml'),/full-path="EPUB\/book.opf"/);
  const opf=files.get('EPUB/book.opf');
  assert.match(opf,/<dc:language>en-US<\/dc:language>/);
  assert.match(opf,/<dc:creator>A &amp; B<\/dc:creator>/);
  assert.match(opf,/properties="nav"/);
  assert.match(opf,/idref="title"[^]*idref="nav"[^]*idref="ch1"[^]*idref="ch2"/);
  assert.match(files.get('EPUB/nav.xhtml'),/ch1\.xhtml[^]*The pier &amp; moon[^]*ch2\.xhtml[^]*Arrival/);
  assert.match(files.get('EPUB/ch1.xhtml'),/“À bord” 🌒 &lt;\/p&gt;&lt;script&gt;/);
  assert.match(files.get('EPUB/ch2.xhtml'),/First line\nSecond line<\/p>\s*<p>  Keep the indent\./);
  const html=readingHtml(copy);
  assert.match(html,/<html lang="en-US"/);
  assert.match(html,/href="#ch1"[^]*The pier &amp; moon[^]*href="#ch2"[^]*Arrival/);
  assert.match(html,/default-src 'none'/);
  const [tag,code]=html.match(/<script>([^]*?)<\/script>/u);
  assert.ok(html.includes(`script-src 'sha256-${createHash('sha256').update(code).digest('base64')}'`));
  assert.doesNotMatch(code,/https?:|fetch\(|storage|alert\(|Arrival/i);
  for(const output of [html.replace(tag,''),...files.values()]){
    assert.doesNotMatch(output,/Newer draft|Closed files|Real name|private pitch|Another project|<script|<iframe|<img/i);
    for(const secret of [one.id,two.id,draft.id,p,copy.review])assert.ok(!output.includes(secret));
  }
  const anonymous=readingCopy(book,p,{...form,byline:'',language:'he'});
  const rtl=(await unzip(await epub(anonymous))).get('EPUB/book.opf');
  assert.doesNotMatch(rtl,/dc:creator/);
  assert.match(rtl,/page-progression-direction="rtl"/);
  assert.match(readingHtml(anonymous),/lang="he" dir="rtl"/);
});

test('private editions keep the reviewed versions and compare by chapter, including insertions, after a restart',async t=>{
  const location=await mkdtemp(join(tmpdir(),'gb-editions-'));
  const path=join(location,'studio.sqlite');
  let store=openStudio(path);
  t.after(async()=>{store.close();await rm(location,{recursive:true,force:true});});
  const project={title:'Working title',description:'Hidden note',creator:'Studio',media:'content'};
  const p=store.createProject(project),q=store.createProject(project);
  const write=(title,body,previous=null)=>store.manuscript.save(p,chapter(title,body,previous));
  const a=write('Before','A long wait.'),b=write('After','The change.'),c=write('Elsewhere','A promise.');
  store.close();
  const old=new DatabaseSync(path);
  try{old.exec('DROP TABLE book_edition; PRAGMA user_version=254;');}finally{old.close();}
  store=openStudio(path);
  const {manuscript:book}=store,{editions}=book;
  assert.deepEqual(editions.list(p),[]);
  const preview=(ids,title=base.title)=>{
    const form={...base,title,selection:JSON.stringify(ids)};
    return {...form,review:readingCopy(book,p,form).review};
  };
  const first=preview([a.id,b.id]);
  assert.throws(()=>editions.keep(p,{...first,byline:'Another name'}),status(409));
  assert.throws(()=>editions.keep(q,first),status(404));
  const id=editions.keep(p,first);
  assert.equal(editions.keep(p,first),id);
  const a2=write('Night','Silence.',a.id);
  const added=editions.keep(p,preview([c.id,a2.id,b.id]));
  const second=editions.keep(p,preview([b.id,a.id],'Morning'));
  assert.equal(editions.list(p).length,3);
  assert.deepEqual(editions.list(q),[]);
  assert.throws(()=>editions.open(q,id),status(404));
  assert.throws(()=>editions.open(p,id,id),status(400));
  assert.throws(()=>editions.open(p,id,uuid()),status(404));
  store.close();
  store=openStudio(path);
  const saved=store.manuscript.editions;
  const original=saved.open(p,id);
  assert.equal(original.edition.entries[0].latest.id,a2.id);
  assert.equal(original.copy.review,first.review);
  assert.equal(original.copy.chapters[0].body,'A long wait.');
  const {edition}=saved.open(p,added,id);
  assert.deepEqual(edition.entries.map(x=>x.labels),[['Added'],['Rewritten','Chapter changed'],[]]);
  const compared=saved.open(p,second,added);
  assert.deepEqual(compared.edition.entries.map(x=>x.labels),[['Moved'],['Moved','Rewritten','Chapter changed']]);
  assert.deepEqual(compared.edition.against.omitted.map(x=>x.revision),[c.id]);
  assert.deepEqual(compared.edition.against.changed,['title']);
  assert.equal(store.manuscript.open(p,a.id).accepted,null);
  assert.equal(store.catalog().length,0);
  assert.doesNotMatch(readingHtml(original.copy),/Silence|Hidden note|A promise/);
});
