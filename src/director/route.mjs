import {StudioError} from '../studio-fields.mjs';
import {readMultipartForm} from '../multipart-form.mjs';
import {limit,practice,readSequence} from './sequence.mjs';
import {offlinePractice} from './portable.mjs';

const uuid='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const directorRoute=new RegExp(`^/studio/projects/(${uuid})/content/director(?:/(preview|practice|r04|r05))?$`);

async function incoming(request){
  const unreadable='Choose one Director sequence file.';
  const form=await readMultipartForm(request,{fileLimit:limit,wrongForm:unreadable,unreadable,tooLarge:'Choose a file up to 64 KiB.'});
  const file=form.get('sequence');
  if(!(file instanceof File)||[...form.keys()].length!==1)throw new StudioError(unreadable);
  return Buffer.from(await file.arrayBuffer());
}

// Preview never creates an import receipt, project copy or note. Only
// Director can approve and write the corresponding frozen storyboard.
export async function serveDirector([,p,action],{store,request,response,query,check,page,render}){
  const project=store.project(p),base='/studio/projects/'+p+'/content/director';
  const get=request.method==='GET';
  if(query.size)throw new StudioError('Open one Director sequence.');
  response.setHeader('Cache-Control','no-store');
  if(get&&!action)return page(response,render({base,project}));
  if(get&&action==='practice'){
    const html=await offlinePractice();
    check();
    response.writeHead(200,{'Content-Type':'text/html; charset=utf-8',
      'Content-Disposition':'attachment; filename="the-lift.html"'});
    return response.end(html);
  }
  if((get&&(action==='r04'||action==='r05'))||(request.method==='POST'&&action==='preview')){
    const bytes=get?await practice(action):await incoming(request);
    check();
    const source=readSequence(bytes);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
    return page(response,render({base,project,source}));
  }
  throw new StudioError('Use the Director sequence controls.',405);
}
