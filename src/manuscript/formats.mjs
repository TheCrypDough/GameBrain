import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {buffer} from 'node:stream/consumers';
import {ZipFile} from 'yazl';

const asset=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n');
const styles=asset('reader.css'),sizing=asset('reader.js');
const hash=text=>createHash('sha256').update(text).digest('base64');
const policy=`default-src 'none'; style-src 'sha256-${hash(styles)}'; script-src 'sha256-${hash(sizing)}'; base-uri 'none'; form-action 'none'`;
const xml='<?xml version="1.0" encoding="UTF-8"?>\n';
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const number=n=>String(n).padStart(2,'0');
const key=n=>'ch'+n;
const lang=copy=>`lang="${copy.language}" dir="${copy.direction}"`;

function cover({title,byline}){
  return `<h1>${escape(title)}</h1>${byline?`<p class="by">${escape(byline)}</p>`:''}`;
}

function contents(copy,href){
  return `<h2 lang="en" dir="ltr">Contents</h2><ol>
    ${copy.chapters.map(({title},i)=>`<li><a href="${href(i+1)}">${escape(title)}</a></li>`).join('\n')}
  </ol>`;
}

function chapter({title,body},n){
  // Preserve line breaks and paragraph indents, including in verse and dialogue.
  return `<header><span aria-hidden="true">${number(n)}</span><h2>${escape(title)}</h2></header>
    <div class="text"><p>${escape(body).replace(/\n\n+/gu,breaks=>breaks.slice(2)+'</p>\n<p>')}</p></div>`;
}

export function readingHtml(copy){
  const {chapters}=copy;
  return `<!doctype html>
<html ${lang(copy)}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>${escape(copy.title)}</title>
<style>${styles}</style>
</head>
<body>
<nav class="tools" aria-label="Reading options" lang="en" dir="ltr">
  <a href="#contents">Contents</a>
  <label><input type="checkbox" id="large"> Larger text</label>
  <label><input type="checkbox" id="night"> Night</label>
</nav>
<main>
<div class="cover" id="book">
  <div class="mark" aria-hidden="true"></div>
  ${cover(copy)}
  <a class="begin" lang="en" dir="ltr" href="#ch1">Begin reading</a>
</div>
<nav id="contents" aria-label="Contents" tabindex="-1">${contents(copy,n=>'#'+key(n))}</nav>
${chapters.map((row,i)=>`<article id="${key(i+1)}" tabindex="-1">
  ${chapter(row,i+1)}
  <footer lang="en" dir="ltr">
    ${i?`<a href="#${key(i)}">Previous</a>`:'<a href="#book">Title page</a>'}
    <span>${i+1} of ${chapters.length}</span>
    ${i<chapters.length-1?`<a href="#${key(i+2)}">Next chapter</a>`:'<a href="#contents">Contents</a>'}
  </footer>
</article>`).join('\n')}
</main>
<script>${sizing}</script>
</body></html>`;
}

// E-readers control font, margins and colours. Keep only the book's structure.
const pageCSS=`h1,h2,header,.by { text-align:center; line-height:1.25 }
h1 { margin-top:20%; font-size:2em }
header { margin:12% 0 2em }
li { margin:0.75em 0 }
.text p { margin:0 0 0.7em; white-space:pre-wrap; orphans:2; widows:2 }
body { overflow-wrap:anywhere }`;
const container=xml+`<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
  <rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

function xhtml(copy,title,body){
  return xml+`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${copy.language}" ${lang(copy)}>
  <head><title>${escape(title)}</title><link rel="stylesheet" href="page.css" type="text/css"/></head>
  <body>${body}</body>
</html>`;
}

function packageDocument(copy,pages){
  const modified=new Date().toISOString().replace(/\.\d+Z$/u,'Z');
  return xml+`<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book">urn:uuid:${randomUUID()}</dc:identifier>
    <dc:title>${escape(copy.title)}</dc:title>
    <dc:language>${copy.language}</dc:language>
    ${copy.byline?`<dc:creator>${escape(copy.byline)}</dc:creator>`:''}
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="style" href="page.css" media-type="text/css"/>
    ${pages.map(([id])=>`<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"${id==='nav'?' properties="nav"':''}/>`).join('\n    ')}
  </manifest>
  <spine page-progression-direction="${copy.direction}">
    ${pages.map(([id])=>`<itemref idref="${id}"/>`).join('\n    ')}
  </spine>
</package>`;
}

export async function epub(copy){
  const pages=[
    ['title',xhtml(copy,copy.title,cover(copy))],
    ['nav',xhtml(copy,'Contents',`<nav epub:type="toc">${contents(copy,n=>key(n)+'.xhtml')}</nav>`)],
    ...copy.chapters.map((row,i)=>[key(i+1),xhtml(copy,row.title,chapter(row,i+1))])
  ];
  const zip=new ZipFile();
  zip.on('error',error=>zip.outputStream.destroy(error));
  const add=(path,value,options)=>zip.addBuffer(Buffer.from(value),path,options);
  // OCF requires mimetype to be stored first without compression or extra fields.
  add('mimetype','application/epub+zip',{compress:false,forceDosTimestamp:true});
  add('META-INF/container.xml',container);
  add('EPUB/book.opf',packageDocument(copy,pages));
  add('EPUB/page.css',pageCSS);
  for(const [id,page] of pages)add('EPUB/'+id+'.xhtml',page);
  zip.end();
  return buffer(zip.outputStream);
}
