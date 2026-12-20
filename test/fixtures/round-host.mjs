import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { realpath, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { openStudio } from '../../src/studio-store.mjs';
import { createWebBuilds } from '../../src/web-build.mjs';
import { createLibraryFiles } from '../../src/library-files.mjs';
import { createReviewMedia } from '../../src/review-media.mjs';
import { createStudioServer } from '../../src/studio-server.mjs';

export const fields={creator:'Studio',title:'Crossing the water',media:'game',description:'Read the sky before leaving port.'};
export const sourceNotes={
  intent:'Help a new player reach the lighthouse.',
  strength:'Preserve the silver ripples beneath the signal.',
  visual:'3',feel:'2',confirm:'yes'
};
export const problems=[
  {title:'Turn',observed:'After the first turn the beam is behind me.',expected:'I see a reflection to the left.'},
  {title:'Sound',observed:'Turn away and the bell is inaudible.',expected:'Keep the bell just above the waves.'},
  {title:'Sign',observed:'After sunset the name is illegible.',expected:'The beacon name stays readable.'}
];
export const plan={change:'Add one soft reflection to the left.',test:'Turn away at sunset. Can you find your way back?',ready:'yes'};
export const scores={visual:'4',feel:'4',kept:'yes',verdict:'candidate',notes:'The reflection stays on the water until I turn back.',confirm:'yes'};
export const trials=problems.map(({title})=>({result:'passed',notes:'Confirmed in the second version. '+title}));

export async function setup(t,media='game') {
  const dir=await realpath(await mkdtemp(join(tmpdir(),'gb-review-round-')));
  const path=join(dir,'studio.sqlite');
  const store=openStudio(path);
  let closed=false;
  const close=()=>{if(!closed)store.close();closed=true};
  t.after(async()=>{close();await rm(dir,{recursive:true,force:true,maxRetries:3})});
  const p=store.createProject({...fields,media});
  const other=store.createProject({...fields,media,title:'Crossing again'});
  const webBuilds=createWebBuilds({sourceDirectory:dir,storageDirectory:join(dir,'web')});
  const reviewMedia=createReviewMedia({sourceDirectory:dir,storageDirectory:join(dir,'movies')});
  const libraryFiles=createLibraryFiles({storageDirectory:join(dir,'library')});
  const tools={webBuilds,reviewMedia,libraryFiles};
  const rounds=store.rounds;
  await mkdir(join(dir,'play'));
  const paths=new Map();
  async function add(label,project=p,text=label,kind=media==='game'?'web':'video') {
    const base={label,notes:'Private note.'};
    if(kind==='web'){
      await writeFile(join(dir,'play','index.html'),'<title>The light</title><p>'+text+'</p>');
      return webBuilds.attach('play',build=>{
        const id=store.addRevision(project,{...base,destination:'browser'},null,null,build);
        paths.set(id,join(dir,'web',build.id,'index.html'));
        return id;
      });
    }
    // Container fixture for integrity checks only. Playback uses real media in the separate tour.
    await writeFile(join(dir,'cut.mp4'),Buffer.from('0000ftypisom0000000000000000000'+text));
    return reviewMedia.attach('cut.mp4',clip=>{
      const id=store.addRevision(project,{...base,destination:'watch'},null,clip);
      paths.set(id,join(dir,'movies',clip.id));
      return id;
    });
  }
  const a=await add('A');
  const key=(id,project=p)=>rounds.list(project).sources.find(s=>s.revision===id).key;
  const form=(id=a,project=p)=>rounds.prepare(project,key(id,project));
  const initial=(extra={})=>({id:randomUUID(),source:key(a),stamp:form().stamp,problems,...sourceNotes,...extra});
  const start=(extra={},opt=tools)=>rounds.start(p,initial(extra),opt);
  const open=(id,candidate)=>rounds.open(p,id,candidate);
  const ready=(id,extra={})=>rounds.ready(p,id,{stamp:open(id).stamp,primary:open(id).issues[0].id,...plan,...extra});
  const grade=async(id,b,extra={},opt=tools)=>rounds.compare(p,id,{stamp:open(id,key(b)).stamp,candidate:key(b),results:trials,...scores,...extra},opt);
  return {dir,path,store,close,p,other,rounds,tools,add,paths,a,key,form,initial,start,open,ready,grade};
}

export async function host(t,data,extras={}) {
  const accessKey=randomUUID();
  const server=createStudioServer({...data.tools,...extras,runner:{},store:data.store,accessKey,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{const done=once(server,'close');server.close();server.closeAllConnections();await done});
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+data.p;
  const root=base+'/review-rounds';
  let cookie='';
  const send=(path,input,site=origin)=>fetch(origin+path,{headers:{Origin:site,Cookie:cookie},redirect:'manual',
    ...input&&{method:'POST',body:new URLSearchParams(input)}});
  const sign=async()=>{cookie=(await send('/studio/sign-in',{key:accessKey})).headers.get('set-cookie').split(';')[0]};
  return {origin,accessKey,base,root,send,sign};
}
