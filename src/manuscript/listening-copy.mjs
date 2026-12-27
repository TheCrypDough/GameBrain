import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {StudioError} from '../studio-fields.mjs';
import {embed,portableMediaLimit} from '../portable-film.mjs';
import {listeningPage} from './listening-page.mjs';
import {soundChanges} from './reel-sound.mjs';

const fail=()=>{throw new StudioError('Choose two pinned sound mixes of the same film, size and pictures.',409)};

function listeningVersion(film){
  return {id:film.versionId,size:film.size,sha256:film.sha256,stamp:film.stamp};
}

export function listeningKey(id,a,b){
  return createHash('sha256').update(JSON.stringify(['listening-v1',id,listeningVersion(a),listeningVersion(b)])).digest('hex');
}

// Bind the order as well as the underlying files. Only this opaque key
// travels home with a listener's note. It confers no authority or access.
export function listeningPair(reels,p,id,{a,b}){
  if(!a||!b||a===b)fail();
  const left=reels.verified(p,id,a),right=reels.verified(p,id,b);
  const {frames,shots,format,quality}=left.job.plan;
  if(quality!==right.job.plan.quality)fail();
  const changes=soundChanges(left.film.choices,right.film.choices,shots);
  if(!changes.length)fail();
  const versions=[left,right].map(({film})=>listeningVersion(film));
  const pair=listeningKey(id,left.film,right.film);
  const starts=shots.map(shot=>shot.start);
  return {versions,review:{pair,frames,starts,format,changes}};
}

export async function downloadListeningCopy({reels,p,id,fields,libraryFiles,response,check}){
  const {versions,review}=listeningPair(reels,p,id,fields);
  if(versions[0].size+versions[1].size>portableMediaLimit)
    throw new StudioError('These movies exceed 96 MiB together. Try HD or a shorter cut.',409);
  for(const version of versions)await libraryFiles.verify(version);
  function confirm(){
    check();
    if(review.pair!==listeningPair(reels,p,id,fields).review.pair)fail();
  }
  const {intro,end}=listeningPage(review);
  async function* file(){
    yield intro;
    for(const [i,version] of versions.entries()){
      confirm();
      yield* embed({path:i?'B.mp4':'A.mp4'},libraryFiles.archiveChunks(version));
    }
    confirm();
    yield end;
  }
  confirm();
  response.setHeader('Content-Type','application/octet-stream');
  response.setHeader('Content-Disposition','attachment; filename="gamebrain-listening-copy.html"');
  response.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
  response.setHeader('X-Content-Type-Options','nosniff');
  await pipeline(Readable.from(file()),response);
}
