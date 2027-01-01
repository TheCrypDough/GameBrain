import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {playerScript} from '../portable-world.mjs';
import {StudioError} from '../studio-fields.mjs';
import {aligned} from './align.mjs';
import {lighting} from './radiance.mjs';
import {course} from './trail.mjs';

const modules=['trail-player','trail','foot','plan','grade','align','map','renderer'].map(name=>'splats/'+name+'.mjs')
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
  const {request,response,formData,check,store:{captures}}=tools;
  const {id,p,plan,renderer}=take;
  const keys=plan.stops.slice(1).map((_,i)=>'clue'+(i+1));
  const fields=await formData(request,12288,['digest','review','mode','title',...keys],['permission']);
  const download=fields.mode==='download';
  const title=line(fields.title,64);
  if(!title||!download&&fields.mode!=='play')throw new StudioError('Name the game and choose Play or Download.');
  const clues=keys.map(k=>line(fields[k],96));
  function current(){
    check();
    const review=captures.notes(p,id)[0];
    if(take.digest!==fields.digest||!review||review.decision!=='approve'||review.id!==fields.review)throw outdated();
    const {pin}=captures.source(p,take.key,take.stamp);
    if(download&&pin&&fields.permission!=='yes')throw new StudioError('Confirm permission to export the visible capture and attribution.');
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
  function* player(){
    yield head;
    for(const [name,buffer] of files){
      yield `<script type="application/octet-stream" id="file:${name}">`;
      for(let offset=0;offset<buffer.length;offset+=49152)yield buffer.toString('base64',offset,offset+49152);
      yield '</script>\n';
    }
    yield end;
  }
  response.setHeader('Content-Security-Policy',policy+"; frame-ancestors 'none'; sandbox allow-scripts");
  response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Referrer-Policy':'no-referrer',...(download&&{'Content-Disposition':'attachment; filename="gamebrain-camera-walk.html"'})});
  await pipeline(player(),response);
}
