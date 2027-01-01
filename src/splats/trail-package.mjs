import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {playerScript} from '../portable-world.mjs';
import {StudioError} from '../studio-fields.mjs';
import {aligned} from './align.mjs';
import {lighting} from './radiance.mjs';
import {course} from './trail.mjs';

const modules=['trail-player','trail','foot','plan','grade','storeys','align','map','renderer'].map(name=>'splats/'+name+'.mjs')
  .concat('portable-data.mjs','scout/plan.mjs','rooms/navigation.mjs','rooms/geometry.mjs','rooms/visit-input.mjs');
const hash=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const cleanCode=code=>code.replace(/\r\n?/gu,'\n');
const local=file=>readFile(new URL(file,import.meta.url),'utf8').then(cleanCode);
let pending;
async function build(){
  // Only static Studio sources reach the bundler. Never cache a project's data.
  const [html,css,script]=await Promise.all([local('trail.html'),local('trail.css'),
    playerScript(fileURLToPath(new URL('../',import.meta.url)),modules,modules[0]).then(cleanCode)]);
  const policy=`default-src 'none'; script-src ${hash(script)}; style-src ${hash(css)}; base-uri 'none'; form-action 'none'`;
  const head=html.replace('<!--policy-->',()=>`<meta http-equiv="Content-Security-Policy" content="${policy}">\n<style>${css}</style>`);
  if(!head.includes(policy)||/<(?:script|\/body|\/html)/iu.test(head))throw Error('Check the offline template.');
  return {head,policy,end:`<script>${script}</script>\n</body></html>`};
}
const outdated=()=>new StudioError('Check and approve the current picture again before playing.',409);
function line(value,limit){
  if(!value.isWellFormed()||value.length>limit||/\p{Cc}/u.test(value))throw new StudioError('Use a single line of text within the limit.');
  return value.trim();
}

export async function playableScan({take,tools,verified}){
  const {request,response,formData,check,store,webBuilds,redirect,libraryFiles}=tools;
  const {captures}=store;
  const {id,p,plan,renderer}=take;
  const keys=plan.stops.slice(1).map((_,i)=>'clue'+(i+1));
  const fields=await formData(request,12288,['digest','review','mode','title',...keys],['permission','label']);
  const download=fields.mode==='download',save=fields.mode==='revision';
  if(save&&!webBuilds)throw new StudioError('Enable browser builds to keep a private game.',409);
  const label=save&&line(fields.label??'',80);
  if(save&&!label)throw new StudioError('Give the private revision a name.');
  const title=line(fields.title,64);
  if(!title||!download&&!save&&fields.mode!=='play')throw new StudioError('Name the game and choose Play, Download or Save.');
  const clues=keys.map(k=>line(fields[k],96));
  function current(){
    check();
    const review=captures.notes(p,id)[0];
    if(take.digest!==fields.digest||!review||review.decision!=='approve'||review.id!==fields.review)throw outdated();
    const {pin}=captures.source(p,take.key,take.stamp);
    if((download||save)&&pin&&fields.permission!=='yes')throw new StudioError('Confirm permission to export the visible capture and attribution.');
  }
  current();
  try{course(plan);}
  catch(e){throw new StudioError(e.message,409);}
  const {head,end,policy}=await (pending??=build().catch(error=>{
    pending=null;
    if(error instanceof StudioError)throw error;
    throw new StudioError('The local player could not be prepared. Check Studio dependencies.',409);
  }));
  current();
  const {data,input:{pin}}=await verified(take);
  current();
  const points=aligned(data.points,plan.scale).data;
  const light=renderer===3?lighting(data,plan.scale):null;
  if(points.length/16!==take.report.visible||renderer===3&&!light)throw outdated();
  // The display sample can be extracted by the recipient. Keep the private
  // pass title, camera origin, pin, source file, team, IDs and review behind.
  const {stops,motion,stride,exposure,walls,climbs}=plan;
  const settings={
    title,clues,renderer,plan:{stops,motion,stride,exposure,walls,climbs,
      ...(plan.track&&{track:{frames:plan.track.frames}})},
    credit:pin?pin.credit:'The Orrery · GameBrain',rights:pin?pin.rights:'Original practice scene.',
    ...(light&&{degree:light.degree,axes:light.axes})
  };
  const bytes=value=>Buffer.from(value.buffer,value.byteOffset,value.byteLength);
  const files=[['settings',Buffer.from(JSON.stringify(settings))],['points',bytes(points)]];
  if(light)files.push(['color',bytes(light.values)]);
  // Stream aligned chunks to bound peak memory for degree-three captures.
  function* player(measure=false){
    yield head;
    for(const [name,buffer] of files){
      yield `<script type="application/octet-stream" id="file:${name}">`;
      if(measure)yield 4*Math.ceil(buffer.length/3);
      else for(let offset=0;offset<buffer.length;offset+=49152)yield buffer.toString('base64',offset,offset+49152);
      yield '</script>\n';
    }
    yield end;
  }
  if(save){
    const open=revision=>redirect(response,`/studio/projects/${p}/canvas?revision=${revision}`);
    const prior=captures.games(p,id,label)[0];
    // The same bytes go to a direct download and a private game revision.
    // Write into one buffer without joining a potentially 40 MiB JS string.
    let size=0;
    for(const part of player(true))size+=typeof part==='number'?part:Buffer.byteLength(part);
    const content=Buffer.alloc(size);
    let pos=0;
    for(const part of player()){
      if(content.write(part,pos)!==Buffer.byteLength(part))throw outdated();
      pos+=Buffer.byteLength(part);
    }
    if(pos!==size)throw outdated();
    if(prior){
      if(prior.sha256!==createHash('sha256').update(content).digest('hex'))
        throw new StudioError('This name holds a different game. Choose another revision name to keep these changes.',409);
      await webBuilds.verify(store.revisionWebBuild(p,prior.id).build);
      current();
      return open(prior.id);
    }
    const revision=await webBuilds.assemble([{path:'index.html',content}],async build=>{
      if(pin)await libraryFiles.verify(pin);
      current();
      return store.addRevision(p,{label,destination:'browser',
        notes:`Find the shot · ${stops.length-1} views to match. Check the route, compare takes and review permission before release.`},
      null,null,{...build,scanGame:{walk:id,review:fields.review},
        provenance:{source:'scan-game',engine:'webgl',version:1,offlineHtml:true}});
    });
    return open(revision);
  }
  response.setHeader('Content-Security-Policy',policy+"; frame-ancestors 'none'; sandbox allow-scripts");
  response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Referrer-Policy':'no-referrer',...(download&&{'Content-Disposition':'attachment; filename="gamebrain-camera-walk.html"'})});
  await pipeline(player(),response);
}
