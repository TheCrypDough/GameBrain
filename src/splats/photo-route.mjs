import { readMultipartForm } from '../multipart-form.mjs';
import { rasterImageTypes } from '../raster-image.mjs';
import { StudioError } from '../studio-fields.mjs';
import { makeCloud } from './photo.mjs';
import { photoLimit,setupHelp } from './photo-worker.mjs';
import { depthRevision,weightHash } from './tools.mjs';

const invalid='Choose a still PNG, JPEG or WebP for each image. Each can be up to 16 MiB.';
function fileInfo(bytes,name){
  const formats={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
  const type=[...rasterImageTypes].find(([,check])=>check(bytes))?.[0];
  if(!type||!Object.hasOwn(formats,type))throw new StudioError(invalid);
  return {bytes,filename:name+'.'+formats[type]};
}
async function image(form,key){
  const file=form.get(key);
  if(file===null||file instanceof File&&!file.size&&!file.name)return null;
  if(!(file instanceof File)||!file.size||file.size>photoLimit)throw new StudioError(invalid);
  return fileInfo(Buffer.from(await file.arrayBuffer()),key==='photo'?'photo':'map');
}

export async function buildPhoto(p,{store,libraryFiles,photoWorker,request,check}){
  if(!photoWorker)throw new StudioError(setupHelp,409);
  if(!libraryFiles)throw new StudioError('Enable private Library storage.',409);
  const form=await readMultipartForm(request,{fileLimit:photoLimit*2,wrongForm:'Use the photo form.',
    unreadable:'Check the image files and retry.',tooLarge:invalid});
  const allowed=['title','credit','rights','clear','photo','map','pin','fov','amount','reverse'];
  for(const key of form.keys())if(!allowed.includes(key)||form.getAll(key).length!==1)
    throw new StudioError('Submit a single photo and at most one depth map.');
  const read=key=>typeof form.get(key)==='string'?form.get(key).trim():'';
  if(read('clear')!=='yes')throw new StudioError('Confirm private rights for both the photo and any depth map.');
  const info={};
  for(const [key,max] of Object.entries({title:96,credit:200,rights:400})){
    const field=read(key);
    if(!field||field.length>max||/[\u0000-\u001f\u007f]/u.test(field))
      throw new StudioError('Include a short title, author credit and rights for the source images.');
    info[key]=field;
  }
  const field=key=>/^(0|[1-9]\d{0,2})$/u.test(read(key))?Number(read(key)):NaN;
  const amount=field('amount'),fov=field('fov'),reverse=read('reverse')==='yes';
  if(!Number.isInteger(amount)||amount>100||!(fov>=25&&fov<=100)||form.has('reverse')&&!reverse)
    throw new StudioError('Check the depth and lens settings.');
  const original=await image(form,'photo'),supplied=await image(form,'map');
  const pinKey=read('pin');
  if(!!original===!!pinKey)throw new StudioError('Use one upload or one pinned photograph.');
  const photos=store.library.photos;
  const pin=pinKey?photos.source(p,pinKey):null;
  let bytes=original?.bytes;
  if(pin){
    const chunks=[];
    for await(const chunk of libraryFiles.archiveChunks(pin))chunks.push(chunk);
    bytes=fileInfo(Buffer.concat(chunks),'photo').bytes;
  }
  check();
  let cloud;
  try{
    const grid=await photoWorker(bytes,supplied?.bytes);
    cloud=makeCloud(grid,{amount,fov,reverse});
  }catch(e){throw new StudioError(e.message,422);}
  check();
  const producer=supplied?{method:'Supplied depth'}:
    {method:'Depth Anything V2 Small',revision:depthRevision,weightHash};
  const recipe={...cloud.record,...producer,plan:{...cloud.record.plan,name:info.title.slice(0,80).trim()}};
  const files={capture:{bytes:cloud.ply,filename:'photo.ply'},depth:{bytes:cloud.depth,filename:'depth.png'},
    ...(original&&{original}),...(supplied&&{supplied})};
  const [saved]=await libraryFiles.retainGeneratedSet(Object.values(files),snapshots=>{
    check();
    return photos.keep(p,{info,pin,recipe},Object.fromEntries(Object.keys(files).map((key,i)=>[key,snapshots[i]])));
  });
  return saved.versionId;
}
