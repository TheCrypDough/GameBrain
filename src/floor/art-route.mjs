import {StudioError} from '../studio-fields.mjs';
import {readArtwork} from '../motion/artwork.mjs';
import {captureStill} from './capture.mjs';

const uid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
const exact=new RegExp('^'+uid+'$','u');
export const artPath=new RegExp('^/studio/projects/('+uid+')/project-art(?:/(current|image)/('+uid+')|/(frame))?$','u');
const invalid=()=>{throw new StudioError('Choose project art from this project.');};

export async function serveHomeArt([,p,kind,id,frame],tools){
  const {store,request,response,query,formData,libraryFiles,page,render,redirect,check}=tools;
  const project=store.project(p),home='/studio/projects/'+p,art=store.homeArt;
  if(frame)return captureStill(p,tools);
  const current=art.current(p);
  function selected(){
    const item=art.current(p);
    if(item.token!==id||!item.version)throw new StudioError('This project picture has changed.',404);
    return item.version;
  }
  async function inspect(version){
    const item=art.picture(p,version);
    const file=await readArtwork(item,libraryFiles);
    check();
    if(art.picture(p,version).sha256!==item.sha256)throw new StudioError('Check the pinned picture.',409);
    return file;
  }
  if(kind){
    if(request.method!=='GET'||query.size)invalid();
    const file=await inspect(kind==='current'?selected():id);
    if(kind==='current')selected();
    return response.writeHead(200,{'Content-Type':file.type,'Content-Length':file.bytes.length}).end(file.bytes);
  }
  if(request.method==='POST'){
    if(query.size)invalid();
    const {prior,action,version,position}=await formData(request,1024,['prior','action'],['version','position']);
    if(action==='room'&&current.version&&version===undefined&&position===undefined){
      check();
      art.choose(p,prior,null);
    }else{
      if(action!=='set'||!exact.test(version)||!/^([0-9]|10)$/u.test(position))invalid();
      await inspect(version);
      art.choose(p,prior,version,Number(position));
    }
    return redirect(response,home);
  }
  if(request.method!=='GET')throw new StudioError('Open the project picture first.',405);
  const index=query.get('page')??'1',image=query.get('image');
  if(query.size!==Number(query.has('page'))+Number(query.has('image'))||
     !/^[1-9]\d{0,6}$/u.test(index)||image!==null&&!exact.test(image))invalid();
  const n=Number(index),rows=art.options(p,n);
  if(n>1&&!rows.length)throw new StudioError('Open the first page of images.',404);
  const version=image??current.version??rows[0]?.id;
  const choice=version&&art.picture(p,version);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; img-src 'self'; script-src 'self'");
  return page(response,render({project,title:store.production.workingTitle(p)?.value||project.title,
    home,current,choice,n,rows:rows.slice(0,6),more:rows.length>6,connected:!!libraryFiles}));
}
