import {StudioError} from '../studio-fields.mjs';

const uid='[a-f0-9-]{36}';
export const steamReviewRoute=new RegExp(`^/studio/projects/(${uid})/marketing/steam/review(?:/(${uid})(?:/(observe|report))?)?$`);
const parse=value=>{
  try{return JSON.parse(value);}
  catch{throw new StudioError('Use the complete Steam review form.');}
};

export async function serveSteamReview([,p,id,op],{store,page,check,formData,request,response,render}){
  const book=store.steamReviews;
  const history=book.history(p);
  const path='/studio/projects/'+p+'/marketing/steam/review';
  response.setHeader('Cache-Control','no-store');
  if(request.method==='GET'&&op!=='observe'){
    const selected=id??history[0]?.id;
    const saved=selected?book.open(p,selected):null;
    if(op==='report'){
      response.writeHead(200,{'Content-Type':'application/json; charset=utf-8',
        'Content-Disposition':'attachment; filename="private-steam-review-'+saved.version+'.json"'});
      return response.end(JSON.stringify({format:'gamebrain.steam.review.v1',private:true,
        notice:'Private planning notes and reported observations. No store submission or launch authorization.',
        ...saved},null,2)+'\n');
    }
    const builds=store.steamInstalls.candidates(p).map(({id,label,platform})=>({id,label,platform}));
    if(saved?.available&&!builds.some(b=>b.id===saved.draft.revision)){
      const {label,platform,id}=saved.proof.info;
      builds.push({label,platform,id});
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; style-src-attr 'none'");
    return page(response,render({project:store.project(p),history,saved,builds,path}));
  }
  if(request.method!=='POST'||id&&op!=='observe')throw new StudioError('Choose a Steam review action.',405);
  function json(body,status=200){
    return response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(body));
  }
  try{
    if(op==='observe'){
      const {stamp,prior,record}=await formData(request,24576,['stamp','prior','record']);
      check();
      book.record(p,id,stamp,parse(record),Number(prior));
      return json({id});
    }
    const {parent,record}=await formData(request,2600000,['parent','record']);
    check();
    return json({id:book.save(p,parent,parse(record))});
  }catch(e){
    if(!(e instanceof StudioError))throw e;
    return json({error:e.message},e.status);
  }
}
