import {planOpening} from './first-look.mjs';

// Only the two chosen lines, their timing and the backdrop can enter
// an opening file. Never serialize the running editor, a project DOM,
// hidden controls, a free-form filename or the source brief.
const key='data-opening-file="';
export function openingBytes(draft){
  const {opening,clue,frames,look}=draft;
  planOpening({opening,clue,frames,look});
  const bytes=new TextEncoder().encode(JSON.stringify({opening,clue,frames,look}));
  return btoa(String.fromCharCode(...bytes));
}
export function readOpening(data){
  if(typeof data!=='string'||data.length>4096)throw new Error('Choose a short opening.');
  const raw=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(data),c=>c.charCodeAt(0)));
  const {opening,clue,frames,look}=JSON.parse(raw);
  const draft={opening,clue,frames,look};
  if(openingBytes(draft)!==data)throw new Error('Choose a GameBrain opening.');
  return draft;
}

// Read the four approved values as text. No HTML parser, script, URL
// or supplied markup is installed into the current page.
export async function importOpening(file){
  if(file.size>256*1024)throw new Error('Choose a smaller opening file.');
  const html=await file.text();
  const slot=/<main class="sl fm" data-opening-file="([A-Za-z0-9+/=]{1,4096})">/u;
  return readOpening(slot.exec(html)?.[1]);
}
export function putOpening(template,draft){
  const value=openingBytes(draft);
  const slot=/<main class="sl fm" data-opening-file="[A-Za-z0-9+/=]*">/gu;
  // The portable runtime also contains the template source needed
  // to make the next copy. Only write to the document, before that script.
  const boundary=template.indexOf('<script type="module" id="gb-runtime"');
  if(boundary<0)throw new Error('The opening player is missing.');
  const head=template.slice(0,boundary);
  const matches=head.match(slot);
  if(matches?.length!==1)throw new Error('Open a fresh copy from Studio.');
  return head.replace(slot,()=>'<main class="sl fm" '+key+value+'">')+template.slice(boundary);
}
export function downloadOpening(template,data){
  const html=putOpening(template,data);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  link.download='GameBrain opening.html';
  document.body.append(link);
  try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)}
}
