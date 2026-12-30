import {StudioError} from '../studio-fields.mjs';
import {movieReply,makeStoryMovie} from './movie.mjs';

const keys=['review','left','right','lead'];
const bad=()=>new StudioError('Choose one film for each action and one opening.');

export async function serveJoinedFilms(p,id,tools){
  const {store,request,response,query,formData,check,page,render,filmPrinter,libraryFiles,webBuilds}=tools;
  const get=request.method==='GET';
  if(!get&&request.method!=='POST')throw new StudioError('Open the films to review.',405);
  if(query.size&&(!get||query.size!==keys.length||!keys.every(key=>query.has(key))))throw bad();
  const root='/studio/projects/'+p;
  const {chapterFilms,chapterReels,storyMovies,storyLab}=store;
  const input=get?(query.size?Object.fromEntries(query):null):await formData(request,512,keys);
  const review=input?input.review:storyLab.open(p,id).reviews[0]?.id;
  const current=()=>{
    check();
    if(response.destroyed)throw new StudioError('Open the two films again.',409);
    return storyLab.approved(p,id,review);
  };
  const take=current();
  const cut=input&&{kind:'paths',left:input.left,right:input.right,lead:input.lead};
  if(cut&&(!['left','right'].includes(cut.lead)||cut.left===cut.right))throw bad();
  const opening=cut&&chapterReels.choicePair(p,id,review,cut);
  const saved=cut&&storyMovies.find(p,id,review,cut);
  const available=!!(filmPrinter?.ready&&filmPrinter.opening&&webBuilds&&libraryFiles);
  const play=revision=>root+'/revisions/'+revision+'/play';
  if(get){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    const menu=chapterReels.choiceMenu(p,id,review);
    const boards=chapterFilms.forTake(p,id).filter(row=>row.review===review);
    return page(response,render({joinFilms:{root,take,review,menu,boards,cut,opening,available,saved:saved&&play(saved)}}));
  }
  if(saved)return movieReply(tools,async()=>play(saved));
  if(!available)throw new StudioError('Enable local film rendering and browser builds on this host.',409);
  return movieReply(tools,async()=>{
    for(const film of opening.endings){
      current();
      await libraryFiles.verify(film.asset);
    }
    const revision=await makeStoryMovie({take,filmPrinter,libraryFiles,webBuilds,opening,check:current,
      save:build=>storyMovies.save(p,id,review,build,cut)});
    current();
    return play(revision);
  });
}
