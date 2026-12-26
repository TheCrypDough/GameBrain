import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {canCarryMovie,downloadMovie} from '../src/portable-film.mjs';
import {StudioError} from '../src/studio-fields.mjs';

function fixture(){
  const clip='media/'+randomUUID()+'.mp4';
  const media=Buffer.alloc(65537,131);
  const scenes=['Opening','Return'].map(id=>({id,clip}));
  const page=()=>Buffer.from('<html><head><style>body {\r\n color:white\r\n}</style></head>'+
    '<body><script type="application/json" id="film">'+JSON.stringify({opening:'Opening',scenes})+
    '</script><script src="player.js" defer></script></body></html>');
  const data=new Map([['index.html',page()],['player.js',Buffer.from('/*original saved script*/\r\n')],[clip,media]]);
  const files=[...data.entries()].map(([path,buffer])=>({path,bytes:buffer.length}));
  const build={id:randomUUID(),playableFilm:{},files};
  const reads=[];
  const builds={
    async verify(value){assert.equal(value,build)},
    async *archiveChunks(value,file){
      assert.equal(value,build);
      reads.push(file.path);
      const bytes=data.get(file.path);
      for(let i=0;i<bytes.length;i+=16384)yield bytes.subarray(i,i+16384);
    }
  };
  const response=new PassThrough();
  const headers=new Map();
  response.setHeader=(name,value)=>headers.set(name,value);
  let body='';
  response.setEncoding('utf8').on('data',chunk=>body+=chunk);
  const run=async(check=()=>{})=>{
    data.set('index.html',page());
    await downloadMovie(response,build,builds,check);
    return body;
  };
  return {media,data,build,headers,reads,scenes,run};
}

test('one embedded asset can supply several scenes without replacing the historical player',async()=>{
  const {run,media,reads,headers}=fixture();
  const html=await run();
  assert.equal(reads.length,3);
  assert.equal(html.split('data-media="').length,2);
  assert.ok(Buffer.from(html.match(/data-media="[^"]+">([^<]+)</u)[1],'base64').equals(media));
  assert.match(headers.get('Content-Disposition'),/^attachment; filename="gamebrain-playable-film-.*\.html"$/u);
  assert.match(html,/original saved script/u);
  for(const type of ['style','script']){
    const text=html.match(new RegExp('<'+type+'>([^]*?)</'+type+'>','u'))[1];
    assert.ok(!text.includes('\r'));
    const digest=createHash('sha256').update(text).digest('base64');
    assert.ok(html.includes(type+"-src 'sha256-"+digest+"'"));
  }
});

test('offline playback checks the session again after verification and before the first response byte',async()=>{
  const {run,reads,headers}=fixture();
  await assert.rejects(run(()=>{throw new StudioError('Expired',401)}),{status:401});
  assert.deepEqual(reads,['index.html','player.js']);
  assert.equal(headers.size,0);
});

test('only bounded playable films with complete local paths can be embedded',async()=>{
  const {build,run,reads}=fixture();
  assert.equal(canCarryMovie({...build,playableFilm:null}),false);
  const clip=build.files.at(-1);
  clip.bytes=96*1024*1024-build.files[0].bytes-build.files[1].bytes;
  assert.equal(canCarryMovie(build),true);
  clip.bytes++;
  await assert.rejects(run(),{status:409});
  assert.deepEqual(reads,[]);
  for(const mutate of [
    f=>{f.scenes[1].clip='https://example.invalid/shot.mp4'},
    f=>{f.scenes[1].captions={path:'media/'+'c'.repeat(64)+'.vtt'}},
    f=>{f.scenes[1]=null},
    f=>{f.build.files.push({path:'notes.txt',bytes:1})},
    f=>{f.data.set('player.js',Buffer.from('</scriPT>'))}
  ]){
    const f=fixture();
    mutate(f);
    await assert.rejects(f.run(),{status:409});
    assert.equal(f.headers.size,0);
  }
});
