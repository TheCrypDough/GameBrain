import {titleMovie} from './movie-route.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {readMultipartForm} from '../multipart-form.mjs';
import {png} from '../frames/pixels.mjs';
import {readArtwork} from '../motion/artwork.mjs';
import {platformHTML,readyCourse} from '../levels/route.mjs';
import {width,height,first,uid,uuid} from './model.mjs';
import {levelOpening,filmOpening} from './player.mjs';

export const titlePath=new RegExp('^/studio/projects/('+uid+')/titles(?:/('+uid+')(?:/(start[.]html)|/motion/([a-z]{1,12})/([0-9]))?)?$','u');
const invalid=()=>{throw new StudioError('Open a title in this project.');};

async function download(tools,p,saved,active){
  const {response,store,libraryFiles}=tools;
  const {design,film}=saved;
  if(design.kind==='card')invalid();
  const bytes=await libraryFiles.readImage(saved.picture);
  if(saved.still)await libraryFiles.verify(saved.still);
  const verify=()=>{
    active();
    if(store.titles.open(p,saved.id).proof!==saved.proof)
      throw new StudioError('Check the saved opening.',409);
  };
  verify();
  if(film){
    await libraryFiles.checkFootage(film,1,true);
    verify();
    return filmOpening(response,saved,bytes,libraryFiles.archiveChunks(film),active,verify);
  }
  const take=await readyCourse(store,p,design.target,libraryFiles,active);
  const html=await platformHTML(take.data,take.art,take.sounds,take.playHints,take.color,levelOpening(design,bytes));
  verify();
  response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':Buffer.byteLength(html),
    'Content-Disposition':'attachment; filename="GameBrain-title-game.html"','Content-Security-Policy':"sandbox; default-src 'none'"});
  return response.end(html);
}

// Receive only a bounded raster from the creator's browser. No encoded
// uploads or source photo metadata enter the generated title picture.
async function proposed(request){
  const fileLimit=width*height*4;
  const form=await readMultipartForm(request,{fileLimit,wrongForm:'Use the title editor.',
    tooLarge:'Save one title picture at a time.',unreadable:'Try the title editor again.'});
  if([...form].length!==2||typeof form.get('data')!=='string')invalid();
  const pixels=form.get('frame');
  if(!pixels||pixels.size!==fileLimit||pixels.type!=='application/octet-stream')invalid();
  let data;
  try{data=JSON.parse(form.get('data'));}catch{invalid();}
  return {data,bytes:png({width,height},Buffer.from(await pixels.arrayBuffer()))};
}

export async function serveTitles([,p,id,standalone,move,length],tools){
  const {request,response,query,libraryFiles,store,check,reply,page,render}=tools;
  const project=store.project(p),book=store.titles;
  if(!libraryFiles?.retainGeneratedSet)throw new StudioError('Connect the Studio Library before saving a title.',409);
  const home='/studio/projects/'+p,base=home+'/titles';
  const active=()=>{
    check();
    if(response.destroyed)throw new StudioError('The title editor disconnected.',409);
  };
  if(move)return titleMovie(p,id,move,Number(length),tools,active);
  if(request.method==='POST'&&!id&&!query.size){
    const {data,bytes}=await proposed(request);
    active();
    const proposal=book.validate(p,data);
    if(proposal.still)await readArtwork(proposal.still,libraryFiles);
    if(proposal.film)await libraryFiles.checkFootage(proposal.film,1,true);
    if(proposal.level)await readyCourse(store,p,proposal.design.target,libraryFiles,active);
    active();
    await libraryFiles.retainGeneratedSet([{filename:'title-card.png',bytes}],([file])=>{
      active();
      return [book.keep(p,data,file,proposal.source)];
    });
    return reply(response,{id:data.id},201);
  }
  if(request.method!=='GET')throw new StudioError('Save a new opening from Title Studio.',405);
  if(id&&query.size)invalid();
  if(id){
    const missing=book.missing(p,id);
    if(missing.length&&standalone)throw new StudioError('Open this title and restore the missing Library pins.',409);
    if(missing.length)return page(response,render({project,home,base,id,missing}));
  }
  const saved=id?book.open(p,id):null;
  if(standalone)return download(tools,p,saved,active);
  const choices=book.choices(p);
  const images=store.motion.images(p).map(({id,title,label})=>({id,title,label}));
  const design=saved?.design??{...first};
  if(query.size){
    const image=query.get('image'),level=query.get('level'),movie=query.get('movie');
    if(query.size!==[image,level,movie].filter(value=>value!==null).length||level&&movie)invalid();
    if(image!==null){
      if(!uuid(image)||!images.some(i=>i.id===image))invalid();
      design.image=image;
    }
    if(level!==null){
      if(!uuid(level)||!choices.games.some(g=>g.id===level))invalid();
      design.kind='game';design.target=level;
    }
    if(movie!==null){
      if(!uuid(movie)||!choices.movies.some(m=>m.id===movie))invalid();
      design.kind='film';design.target=movie;
    }
  }
  if(saved)await libraryFiles.verify(saved.picture);
  active();
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self' blob:; connect-src 'self'");
  const name=store.production.workingTitle(p)?.value||project.title;
  const motion=saved?{available:!!(tools.filmPrinter?.ready&&tools.filmPrinter.title),
    clips:store.titleMovies.all(p,id).map(({id,asset,move,seconds,pinned,cut,lead})=>({id,asset,move,seconds,pinned,cut,lead}))}:null;
  return page(response,render({project,home,base,design,name,images,saved,motion,next:randomUUID(),...choices}));
}
