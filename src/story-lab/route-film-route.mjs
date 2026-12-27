import {StudioError} from '../studio-fields.mjs';
import {filmCaptions} from './film.mjs';
import {movieReply} from './movie.mjs';
import {hasSetGeometry} from './location.mjs';

const pick=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const versionId=value=>{
  if(!pick.test(value))throw new StudioError('Choose a saved route film.');
  return value;
};

export async function serveRouteFilm(p,id,tools){
  const {store,request,response,query,formData,check,redirect,page,render,filmPrinter,libraryFiles}=tools;
  const project=store.project(p),films=store.routeFilms;
  const root='/studio/projects/'+p,base=root+'/story-lab',url=base+'/'+id+'/path-film';
  const key=id+'/path-film';
  async function verifyFile(version){
    if(!libraryFiles)throw new StudioError('Connect the Studio Library to check this file.',409);
    const film=films.open(p,id,version);
    await libraryFiles.verify({id:version,size:film.size,sha256:film.sha256});
    check();
  }
  if(request.method==='GET'){
    if(query.size!==1)throw new StudioError('Choose one saved route film.');
    if(query.get('progress')==='1'){
      store.storyLab.open(p,id);
      const progress=filmPrinter?.progress(key)??null;
      return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(progress));
    }
    const captions=query.has('captions');
    const film=films.open(p,id,versionId(query.get(captions?'captions':'version')));
    if(captions){
      if(!film.current)throw new StudioError('Choose a film with current approvals.',409);
      const data=filmCaptions(film.plan);
      return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8',
        'Content-Disposition':'attachment; filename="story-route.vtt"','Cache-Control':'no-store'}).end(data);
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; media-src 'self'; connect-src 'self'");
    const canBlend=film.current&&tools.cutExporter.canBlend&&film.plan.segments.every(part=>part.set&&hasSetGeometry({set:part.set}));
    return page(response,render({project,base,id,routeFilm:{...film,canBlend}}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Open the route to save it.',405);
  const fields=await formData(request,512,['intent'],['subject','version']);
  check();
  if(fields.intent==='place'&&fields.subject===undefined){
    await verifyFile(versionId(fields.version));
    const board=films.place(p,id,versionId(fields.version));
    return redirect(response,root+'/content/storyboards/'+board+'/2');
  }
  if(!['render','blender'].includes(fields.intent)||!fields.subject||fields.version!==undefined)
    throw new StudioError('Choose a single film route.');
  const {subject}=fields;
  function current(){
    check();
    if(response.destroyed)throw new StudioError('The client disconnected. Preview the route again.',409);
    films.check(p,id,subject);
  }
  if(fields.intent==='blender'){
    const route=films.selectedTakes(p,id,subject);
    if(!tools.cutExporter.canBlend)throw new StudioError('Configure Blender on the Studio host to download the film.',409);
    if(!route.every(take=>hasSetGeometry(take.location)))
      throw new StudioError('Stage and approve every set on this route before opening it in Blender.',409);
    return tools.cutExporter.scene({response,saved:route[0],route,recheck:current,engine:'blender'});
  }
  const cut=films.prepare(p,id,subject);
  return movieReply(tools,async()=>{
    let version=cut.prior;
    if(version)await verifyFile(version);
    else{
      if(!filmPrinter?.ready||!libraryFiles)throw new StudioError('Enable the local movie renderer on this host.',409);
      const [pin]=await filmPrinter.print({key,source:'story-route',plan:cut.plan,check:current,save:(file,report)=>{
        current();
        return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
          current();
          return [films.save(p,id,subject,snapshot,report)];
        });
      }});
      version=pin.versionId;
    }
    current();
    return url+'?version='+version;
  });
}
