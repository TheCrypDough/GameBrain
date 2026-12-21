import { StudioError } from '../studio-fields.mjs';
import { readMultipartForm } from '../multipart-form.mjs';
import { rasterImageTypes } from '../raster-image.mjs';
import { stillSize } from '../screen-practice-player.mjs';
import { photoLimit } from '../splats/photo-worker.mjs';
import { oneLine } from './location.mjs';
import { permission } from './store.mjs';
import { formats } from './commons.mjs';

const unreadable='Use JPEG, PNG or WebP images up to 16 MiB and 24 megapixels each.';
function dimensions(bytes){
  const [width,height]=stillSize(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
  if(!width||!height||width*height>24_000_000||bytes.length>photoLimit)throw new StudioError(unreadable);
  return {width,height};
}

async function save({libraryFiles,check,store},p,id,fields,files){
  return libraryFiles.retainGeneratedSet(files,staged=>{
    check();
    return store.library.places.retain(p,id,fields,staged.map((snapshot,i)=>({
      snapshot,info:files[i].info,record:files[i].record
    })));
  });
}
export async function collect(tools,p,id,fields){
  permission(fields);
  const reviewed=oneLine(fields.credit,'Credit',200);
  const comment=oneLine(fields.terms,'Usage terms',225);
  tools.check();
  const {info,bytes,filename}=await tools.search.collect(id,fields.token);
  tools.check();
  dimensions(bytes);
  return save(tools,p,id,fields,[{bytes,filename,record:{kind:'commons',...info},
    info:{title:info.title.slice(0,120),label:'Place photo · Commons',tool:'GameBrain · Places',
      credit:reviewed,source:info.source,rights:info.license+' · '+comment+' · Check the original terms before release.'}}]);
}
export async function upload(tools,p,id,series=false){
  const form=await readMultipartForm(tools.request,{fileLimit:32*1024*1024,wrongForm:unreadable,unreadable,
    tooLarge:'Choose up to 32 MiB of photos per upload.'});
  const list=form.getAll('photos');
  if(list.length<1||list.length>8)throw new StudioError('Choose one to eight images.');
  for(const name of form.keys())if(name!=='photos'&&
      (!(series&&name==='first')&&!['title','credit','rights','role','note','cleared'].includes(name)||form.getAll(name).length!==1))
    throw new StudioError('Check the photo details.');
  const fields=Object.fromEntries(form);
  permission(fields);
  const title=oneLine(fields.title,'Title',96);
  const first=series&&fields.first?Number(fields.first):null;
  if(first!==null&&(!Number.isSafeInteger(first)||first<1||first+list.length>49))
    throw new StudioError('Keep the set to 48 photos.');
  const credit=oneLine(fields.credit,'Credit',200),rights=oneLine(fields.rights,'Usage terms',400);
  const files=[];
  for(const item of list){
    if(!(item instanceof File)||!item.size||item.size>photoLimit)throw new StudioError(unreadable);
    const bytes=Buffer.from(await item.arrayBuffer());
    const type=[...rasterImageTypes].find(([,matches])=>matches(bytes))?.[0];
    if(!type||!Object.hasOwn(formats,type))throw new StudioError(unreadable);
    files.push({bytes,filename:'place.'+formats[type],record:{kind:'upload',...dimensions(bytes)},
      info:{title:first===null?(list.length===1?title:title+' · '+(files.length+1)):
        title+' · '+String(first+files.length).padStart(2,'0'),label:'Place photo',tool:'GameBrain · Places',credit,rights}});
  }
  tools.check();
  return save(tools,p,id,fields,files);
}

export async function attach(tools,p,id,fields){
  permission(fields);
  const pin=tools.store.library.photos.source(p,fields.pin);
  const chunks=[];
  for await(const chunk of tools.libraryFiles.archiveChunks(pin))chunks.push(chunk);
  const bytes=Buffer.concat(chunks);
  if(!rasterImageTypes.get(pin.preview)?.(bytes))throw new StudioError(unreadable);
  const record={kind:'pin',...dimensions(bytes)};
  tools.check();
  return tools.store.library.places.retain(p,id,fields,[{pin,record}]);
}

export function notebook(site,pictures){
  return {format:'GameBrain place 1',site,
    caution:site.localOnly?'Private photo set. Confirm coverage and reuse terms independently.':'Private planning file. Includes coordinates. Confirm the position, coverage and reuse terms independently.',
    pictures:pictures.map(({version,role,note,review,revision,pinned,title,source,sha256,credit,rights})=>({
      version,role,note,revision,available:!!pinned,title,source,sha256,credit,rights,review
    }))};
}
