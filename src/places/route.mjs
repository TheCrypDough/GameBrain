import { StudioError } from '../studio-fields.mjs';
import { kml } from './location.mjs';
import { collect,attach,upload,notebook } from './files.mjs';

const uid='[a-f0-9-]{36}';
export const placeRoute=new RegExp(`^/studio/projects/(${uid})/places(?:/(local|lookup|point|${uid})(?:/(search|collect|pin|upload|label|place[.]kml|sources[.]json|thumbnail)(?:/(${uid}))?)?)?$`);
const apiFields={lookup:['words'],point:['token'],search:['mode','radius','words'],
  collect:['token','role','note','credit','terms']};
const wrong=()=>new StudioError('Choose a location action.',405);

export async function servePlace([,p,id,op,key],tools){
  const {store,formData,request,response,search,page,redirect,libraryFiles,check,render}=tools;
  const {places,photos}=store.library;
  const base='/studio/projects/'+p+'/places';
  const project=store.project(p);
  if(id==='local'){
    if(request.method!=='POST'||op)throw wrong();
    const fields=await formData(request,1024,['name']);
    check();
    return redirect(response,base+'/'+places.add(p,fields,null,true)+'/reconstruct');
  }
  const global=id==='lookup'||id==='point';
  if(global&&op||!!key!==(op==='thumbnail'))throw wrong();
  const site=id&&!global?places.open(p,id):null;
  if(site?.localOnly&&['search','collect','thumbnail','place.kml'].includes(op))throw wrong();
  const path=site?base+'/'+id:base;
  const post=request.method==='POST';
  if(!post&&request.method!=='GET')throw wrong();
  const data=(value,type='application/json; charset=utf-8',filename,status=200)=>{
    const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));
    response.writeHead(status,{'Content-Type':type,'Content-Length':bytes.length,
      ...(filename&&{'Content-Disposition':'attachment; filename="'+filename+'"'})}).end(bytes);
  };
  const action=global?id:op;
  if(Object.hasOwn(apiFields,action)){
    if(!post)throw wrong();
    try{
      const fields=await formData(request,8192,apiFields[action],action==='collect'?['cleared']:[]);
      check();
      let result;
      if(action==='lookup')result=await search.lookup(p,fields.words);
      else if(action==='point')result=await search.resolve(p,fields.token);
      else if(action==='search')result=await search.photos(id,site,fields);
      else{
        if(!libraryFiles)throw new StudioError('Enable the private Library on this host.',409);
        const [pin]=await collect(tools,p,id,fields);
        result={key:pin.versionId};
      }
      check();
      return data(result);
    }catch(e){
      if(!(e instanceof StudioError))throw e;
      return data({error:e.message},undefined,undefined,e.status);
    }
  }
  if(post&&!id){
    const fields=await formData(request,4096,['name','latitude','longitude','heading','pitch','fov','token']);
    const point=fields.token?search.point(p,fields.token):null;
    check();
    return redirect(response,base+'/'+places.add(p,fields,point));
  }
  if(post&&op==='label'){
    const fields=await formData(request,4096,['id','revision','role','note']);
    check();
    places.edit(p,id,fields.id,fields);
    return redirect(response,path+'#pictures');
  }
  if(post&&(op==='pin'||op==='upload')){
    if(!libraryFiles)throw new StudioError('Enable the private Library on this host.',409);
    if(op==='pin'){
      const fields=await formData(request,4096,['pin','role','note'],['cleared']);
      await attach(tools,p,id,fields);
    }else await upload(tools,p,id);
    return redirect(response,path+'#pictures');
  }
  if(post)throw wrong();
  if(op==='thumbnail'){
    const {type,bytes}=await search.preview(id,key);
    check();
    return data(bytes,type);
  }
  if(op==='place.kml')return data(Buffer.from(kml(site)),'application/vnd.google-earth.kml+xml','place.kml');
  const pictures=site?places.pictures(p,id):[];
  if(op==='sources.json')return data(notebook(site,pictures),undefined,'place-sources.json');
  if(op)throw wrong();
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; connect-src 'self'; style-src-attr 'none'");
  return page(response,render({project,base,path,site,pictures,list:places.list(p),
    images:site?photos.choices(p):[],storage:!!libraryFiles}));
}
