import {mkdir,mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {StudioError} from '../studio-fields.mjs';
import {setGuides} from './set-guides.mjs';
import {scanCamera,scanSample} from './scan-kit.mjs';

const earlier=()=>new StudioError('Check the original camera pass and its latest picture approval.',409);

// Shares the host's single Blender slot. Only a fixed script and new scratch
// data are passed to the editor. No uploaded project or Python is opened.
export function createScanExporter(writer,scratchRoot,turn){
  return async function download(take,tools,verified){
    const {request,response,check,store:{captures},formData,libraryFiles}=tools;
    const {p,id}=take;
    const fields=await formData(request,4096,['digest','review','include'],['permission']);
    if(!['camera','model','camera-guides','model-guides'].includes(fields.include))
      throw new StudioError('Choose the camera, model or set guides.');
    const model=fields.include.startsWith('model'),guides=fields.include.endsWith('-guides');
    function current(){
      check();
      const approval=captures.notes(p,id)[0];
      if(take.digest!==fields.digest||approval?.decision!=='approve'||fields.review!==approval.id)throw earlier();
      const {pin}=captures.source(p,take.key,take.stamp);
      if(pin&&model&&fields.permission!=='yes')throw new StudioError('Confirm permission for the visible capture and credit in the Blender file.');
      return pin;
    }
    current();
    const done=await turn('scan',p,id);
    try{
      current();
      const {data}=await verified(take);
      const pin=current();
      const kit=scanCamera(take);
      if(guides){
        kit.guides=setGuides(take.plan);
        if(!kit.guides.length)throw new StudioError('Add a player wall, lift or climb before including set guides.');
      }
      await mkdir(scratchRoot,{recursive:true,mode:0o700});
      const dir=await mkdtemp(join(scratchRoot,'scan-'));
      const put=(name,v)=>writeFile(join(dir,name),v,{flag:'wx',mode:0o600});
      let bytes;
      try{
        if(model){
          const {scan,ply}=scanSample(data,take);
          kit.scan=scan;
          await put('view.ply',ply);
          await put('CREDITS.txt',pin?[pin.credit,pin.rights].join('\n'):'The Orrery · GameBrain\nOriginal practice scene.');
        }
        await put('camera.json',JSON.stringify(kit));
        current();
        const file=join(dir,'Shot.blend');
        await writer(dir,file,[file,'scan']);
        current();
        if((await stat(file)).size>96*1024*1024)throw earlier();
        bytes=await readFile(file);
      }finally{
        await rm(dir,{recursive:true,force:true,maxRetries:4});
      }
      if(pin)await libraryFiles.verify(pin);
      current();
      response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':bytes.length,
        'Content-Disposition':'attachment; filename="Camera'+(guides?'-guides':'')+'-v'+take.version+'.blend"','Cache-Control':'no-store'}).end(bytes);
    }catch(error){
      if(error instanceof StudioError)throw error;
      throw new StudioError(model?'Check the capture and Blender 5.3 Gaussian support on the Studio host. Try the camera alone.':
        'Check the capture and Blender installation on this Studio host.',409);
    }finally{done();}
  };
}
