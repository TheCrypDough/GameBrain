import test from 'node:test';
import assert from 'node:assert/strict';
import {firstTrack,readTrack,trackFile,seconds,nextCue,validateTrack,cueAt,lastTime} from '../src/workspace/screen-cues.mjs';
import {captionText,webVtt,parseCaptions,verifyCaptions} from '../src/captions.mjs';
import {subRip} from '../src/workspace/caption-text.mjs';

const a={key:'door.open',start:50,end:1003,text:'Step inside.'};
const b={key:'door.closed',start:1003,end:5014,text:'Lock <A> & wait.\nPorte fermée.'};
const track={...firstTrack(),cues:[a,b]};

test('screen cues share the cut formatter and preserve exact millisecond boundaries',()=>{
  assert.deepEqual(readTrack(trackFile(track)),track);
  assert.equal(cueAt(track.cues,49),undefined);
  assert.equal(cueAt(track.cues,50),a);
  assert.equal(cueAt(track.cues,1003),b);
  assert.equal(cueAt(track.cues,5014),undefined);
  assert.equal(nextCue([a,b],'Go').start,b.end);
  assert.equal(seconds('8,017'),8017);
  assert.equal(seconds('.8'),800);
  for(const x of ['12.0001','-1','1e8','','1.1.'])assert.ok(Number.isNaN(seconds(x)));
  const saved=parseCaptions({label:'Door',language:'en',cues:captionText(track.cues)});
  assert.doesNotThrow(()=>verifyCaptions(saved,5014));
  assert.equal(webVtt(track),webVtt(saved));
  assert.match(subRip(track),/00:00:01,003 --> 00:00:05,014\r\nLock &lt;A&gt; &amp; wait\.\r\nPorte fermée\./);
  assert.throws(()=>verifyCaptions(saved,5013));
});

test('screen cues reject malformed, overlapping, private or oversized imports',()=>{
  for(const values of [{type:'other'},{title:'private'},{version:2},{mode:'other'},{frame:1},{cues:[]},
    {cues:[b,a]},{cues:[null]},{cues:[a,{...b,key:a.key}]},{cues:[a,{...b,start:1002}]},
    {cues:Array.from({length:24},(_,i)=>({key:'k'+i,start:i,end:i+1,text:'y'.repeat(1000)}))}])
    assert.throws(()=>readTrack(JSON.stringify({...track,...values})));
  for(const fields of [{key:'Bad'},{key:'../../note'},{key:' '},{start:.1},{start:-1},{end:50},{end:lastTime+1},
    {text:'a --> b'},{text:'a\n \nb'},{text:'\ud800'},{text:' \u0000'},{text:'a'.repeat(1201)},{private:true}])
    assert.throws(()=>validateTrack({...track,cues:[{...a,...fields}]}));
  assert.throws(()=>readTrack('broken'));
});
