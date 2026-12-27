import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {createWebBuilds} from '../src/web-build.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {outputOptions} from '../src/film-print/encode.mjs';
import {storyPrint,pathText} from '../src/story-lab/ending-movie.mjs';

test('only a saved Story lab movie offers the two-clip print',()=>{
  const source={scenes:3,sourceRenders:[],storyReview:'1'.repeat(64)};
  assert.equal(storyPrint({playableFilm:source}),true);
  assert.equal(storyPrint({}),false);
  for(const other of [{storyReview:null},{storyReview:'f'.repeat(63)},{sourceRenders:['one']},
    {sourceRenders:''},{scenes:'3'},{scenes:2},{storyReview:[source.storyReview]}])
    assert.equal(storyPrint({playableFilm:{...source,...other}}),false);
  assert.equal(createFilmPrinter({enabled:false,scratchRoot:'private'}).ending,null);
});

test('story text on the cut includes only the lines seen on the path and follows the picture clock',()=>{
  const line=(start,text)=>({start,line:text,clue:''});
  const first={fps:24,cues:[line(0,'')],decision:{line:'Read <this> & wait',clue:'A veil'},afterSkip:'Skipped'};
  const last={fps:24,cues:[line(0,'Pull it'),line(12,'A doorway')]};
  const text=hold=>pathText(first,last,{frames:84+hold,first:60,hold});
  assert.equal(text(0),'WEBVTT\n\n1\n00:00:00.500 --> 00:00:02.500\nRead &lt;this&gt; &amp; wait\nA veil\n\n'+
    '2\n00:00:02.500 --> 00:00:03.000\nPull it\n\n3\n00:00:03.000 --> 00:00:03.500\nA doorway\n');
  assert.match(text(120),/00:00:02.500 --> 00:00:07.500\nRead/);
  const shot={fps:24,cues:[line(0,'The last crossing'),line(1,'The promise')],afterSkip:'Ignored'};
  const short=pathText(shot,last,{frames:52,first:4,hold:24});
  assert.match(short,/00:00:00.042 --> 00:00:01.167\nThe promise/);
  assert.doesNotMatch(short,/Ignored/);
  const timings={frames:13,first:1,hold:0};
  const one=pathText(first,{fps:24,cues:[line(0,'Blue')]},timings);
  assert.match(one,/00:00:00.000 --> 00:00:00.042\nRead/);
  for(const change of [{fps:30},{cues:[]},{cues:[null]},{cues:[line(0,'A'),line(0,'B')]},
    {cues:[line(0,'A'),line(.5,'B')]},{cues:[line(1,'One')]},{cues:[line(0,3)]},{}])
    assert.throws(()=>pathText(first,{...last,...change},timings),/original Story lab movie/);
});

const run=promisify(execFile);
async function ffmpeg(args){
  return (await run(process.env.GAMEBRAIN_FFMPEG??'ffmpeg',['-nostdin','-v','error',...args],
    {windowsHide:true,timeout:25000,encoding:'buffer',maxBuffer:2000000})).stdout;
}

async function source(dir,path,size,color,frames){
  const video='color=color='+color+':size='+size+':rate=24,trim=end_frame='+frames;
  const audio='sine=frequency=420:sample_rate=48000,atrim=end_sample='+frames*2000;
  const file=join(dir,path);
  await ffmpeg(['-f','lavfi','-i',video,'-f','lavfi','-i',audio,...outputOptions(file,'1:a:0')]);
  return {path,content:await readFile(file)};
}

test('a single opening frame survives a straight cut, a silent hold, cancellation and a changed file',{
  skip:process.env.GAMEBRAIN_TEST_FFMPEG!=='1',timeout:90000
},async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-ending-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(dir,'builds'),scratchRoot=join(dir,'work');
  const webBuilds=createWebBuilds({storageDirectory});
  const build=await webBuilds.assemble([
    {path:'index.html',content:Buffer.from('<title>test</title>')},
    await source(dir,'first.mp4','720x1280','red',1),
    await source(dir,'second.mp4','1280x720','blue',19),
    await source(dir,'square.mp4','720x720','white',1)
  ],b=>b);
  // No headless browser is required to use an existing film.
  const printer=createFilmPrinter({enabled:true,scratchRoot});
  const [first,second,square]=build.files.filter(f=>f.path.endsWith('.mp4'));
  const cancel=new AbortController();
  const job={key:'test',hold:0,build,webBuilds,files:[first,second],signal:cancel.signal,check(){},
    async save(){assert.fail('unexpected download')}};
  const render=extra=>printer.ending({...job,...extra});
  await assert.rejects(render({hold:241}),/Choose a hold/);
  await assert.rejects(render({files:[square,second]}),/Check both saved clips/);
  const starting=render({});
  await assert.rejects(render({}),/Another film/);
  cancel.abort();
  await assert.rejects(starting);
  assert.deepEqual(await readdir(scratchRoot),[]);
  for(const hold of [0,24]){
    const frames=20+hold;
    const saved=await render({hold,signal:new AbortController().signal,async save({path},info){
      assert.deepEqual(info,{first:1,ending:19,hold,frames,width:720,height:1280});
      const decode=args=>ffmpeg(['-threads','2','-i',path,...args,'pipe:1']);
      const pixels=await decode(['-an','-vf','scale=18:32','-threads','1','-pix_fmt','rgb24','-f','rawvideo']);
      assert.equal(pixels.length,18*32*3*frames);
      const channel=(f,y,c)=>pixels[(f*32*18+y*18+9)*3+c];
      for(let f=0;f<frames;f++){
        assert.ok(channel(f,16,f<=hold?0:2)>225);
        if(f>hold)assert.ok(channel(f,0,2)<8);
      }
      const pcm=await decode(['-vn','-f','s16le']);
      const peak=f=>{
        let max=0;
        for(let i=300;i<1700;i++)max=Math.max(max,Math.abs(pcm.readInt16LE((f*2000+i)*2)));
        return max;
      };
      assert.ok(peak(0)>500&&peak(hold+1)>500&&peak(frames-1)>500);
      if(hold)assert.ok(peak(5)<4&&peak(hold-1)<4);
      return true;
    }});
    assert.equal(saved,true);
    assert.deepEqual(await readdir(scratchRoot),[]);
  }
  await writeFile(join(storageDirectory,build.id,second.path),Buffer.alloc(second.bytes));
  await assert.rejects(render({signal:new AbortController().signal}),/changed/);
  assert.deepEqual(await readdir(scratchRoot),[]);
  assert.equal(printer.progress(job.key),null);
});
