import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { bake } from './path.mjs';
import { checkedFrame } from './review.mjs';

export async function moveRoute([,projectId,id,action],{store,request,response,query,formData,redirect,page,render,check,moveExporter}) {
  const moves=store.library.moves;
  const project=store.project(projectId);
  const base='/studio/projects/'+projectId+'/content/moves';
  const open=move=>redirect(response,base+'/'+move.id);
  if(request.method==='GET') {
    const take=id&&moves.get(projectId,id);
    if(take&&action==='path.json') {
      response.setHeader('Content-Type','application/json');
      response.setHeader('Content-Disposition','attachment; filename="camera-path-v'+take.version+'.json"');
      return response.end(JSON.stringify(bake(take.spec)));
    }
    if(!action){
      const history=take?moves.history(projectId,id):[];
      const prior=take?.parent?moves.get(projectId,take.parent):undefined;
      const outputs=take?moves.outputs(projectId,id):[];
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'");
      const at=take&&query.has('at')?checkedFrame(query.get('at'),take.spec):0;
      return page(response,render({project,base,take,prior,history,at,items:moves.list(projectId),shelf:moves.shelf(),
        outputs,tools:moveExporter?.tools??[],next:randomUUID()}));
    }
  }
  if(request.method==='POST'){
    if(!id){
      const fields=await formData(request,32*1024,['id','parent','title','notes','spec']);
      check();
      let spec;
      try{spec=JSON.parse(fields.spec)}catch{throw new StudioError('Check the camera move and save again.')}
      return open(moves.save(projectId,{...fields,parent:fields.parent||null,spec}));
    }
    if(action==='pin'){
      const {stamp}=await formData(request,256,['stamp']);
      check();
      if(!moveExporter) throw new StudioError('Enable Blender or FFmpeg on this Studio host first.',409);
      await moveExporter({library:store.library,projectId,id,stamp,check});
      return redirect(response,base+'/'+id+'#outputs');
    }
    if(action==='reuse'){
      const fields=await formData(request,512,['id']);
      check();
      return open(moves.reuse(projectId,id,fields.id));
    }
    if(action==='share'||action==='remove'){
      const fields=await formData(request,1400,action==='share'?['label']:[]);
      check();
      moves.share(projectId,id,action==='share'?fields.label:null);
      return redirect(response,base+'/'+id+'#shelf');
    }
  }
  throw new StudioError('Camera action unavailable.',405);
}
