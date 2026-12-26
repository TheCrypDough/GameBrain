import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

export const maxChapters=300,maxCharacters=3_000_000;

function plain(value,label,limit,optional=false){
  if(typeof value!=='string'||value.length>limit||!value.isWellFormed()||
      /[\x00-\x1f\x7f\ufffe\uffff]/u.test(value)||(!optional&&!value.trim()))
    throw new StudioError(label+' needs one line of plain text, up to '+limit+' characters.');
  return value.trim();
}

function locale(raw){
  try{
    const id=plain(raw,'Language',64);
    const [language]=Intl.getCanonicalLocales(id);
    const {direction}=new Intl.Locale(language).getTextInfo();
    return {language,direction};
  }catch{
    throw new StudioError('Use a language code such as en, es or pt-BR.');
  }
}

function selected(raw){
  let ids;
  if(typeof raw==='string'){
    try{ids=JSON.parse(raw)}catch{}
  }
  if(!Array.isArray(ids)||!ids.length||ids.length>maxChapters)
    throw new StudioError('Choose 1–'+maxChapters+' chapters for this copy.');
  return ids;
}

// Private drafts are eligible. Approval is for the separate act of adapting a
// passage. Never pull the latest draft, an approval or a linked take into a copy.
export function readingCopy(book,p,{title,byline,language,selection}){
  const info={title:plain(title,'Title',160),byline:plain(byline,'Author',120,true),...locale(language)};
  const seen=new Set();
  let size=0;
  const chapters=selected(selection).map(id=>{
    const row=book.open(p,id);
    if(seen.has(row.chapter))throw new StudioError('Choose just one version of each chapter.');
    seen.add(row.chapter);
    if(/[\ufffe\uffff]/u.test(row.title)||/[\ufffe\uffff]/u.test(row.body))
      throw new StudioError('One version contains a character an e-reader cannot display. Save a corrected draft.');
    size+=Array.from(row.body).length;
    if(size>maxCharacters)throw new StudioError('Choose a shorter selection. One copy holds up to 3 million characters.');
    return {id:row.id,title:row.title,version:row.version,body:row.body};
  });
  const review=createHash('sha256').update(JSON.stringify([p,info,chapters])).digest('hex');
  return {...info,chapters,review};
}

export function verifyCopy(copy,review){
  if(copy.review!==review)throw new StudioError('This selection has changed. Preview the reading copy again.',409);
}
