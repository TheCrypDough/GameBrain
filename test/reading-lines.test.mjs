import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAlong} from '../src/manuscript/read-along.mjs';
import {readingSections,spanFor,linesPerRead} from '../src/manuscript/reading-lines.mjs';

test('break a reading at quoted speech and paragraphs without guessing its speaker',()=>{
  const body='This stays out.\n  At noon, “All clear,” she whispered.\n«Encore!»\n「行こう」  \nDo not read.';
  const a=body.indexOf('  At'),b=body.indexOf('\nDo');
  const [rows]=readingSections(body,a,b);
  assert.deepEqual(rows.map(r=>[body.slice(r.start,r.end),r.quote]),[
    ['At noon,',false],['“All clear,”',true],['she whispered.',false],['«Encore!»',true],['「行こう」',true]]);
  assert.deepEqual(spanFor(body,a,b),[a+2,b-2]);
  assert.deepEqual(readingSections('🌛 water',1,5),[]);
  assert.deepEqual(readingSections(body,-1,42),[]);
  assert.deepEqual(readingSections(body,10,10),[]);
});

test('the whole draft survives page boundaries, one long word and an incomplete final page',()=>{
  const body=['He said, "Wait."','🌳'.repeat(607),'six o’clock. '.repeat(503),...Array(31).fill('The lamp swung.')].join('\n');
  const pages=readingSections(body);
  assert.ok(pages.length>3);
  assert.ok(pages.every((rows,i)=>i===pages.length-1?rows.length<=linesPerRead:rows.length===linesPerRead));
  let last=0;
  for(const {start,end} of pages.flat()){
    assert.ok(start>=last&&end>start&&end-start<=420);
    assert.equal(body.slice(last,start).trim(),'');
    assert.ok(body.slice(start,end).isWellFormed());
    last=end;
  }
  assert.equal(body.slice(last).trim(),'');
});

test('a reading keeps the selected words as text in the player and caption downloads',()=>{
  const line='One\n\n--> <script>never()</script> & <b>two</b>';
  const html=readAlong('</title><img src=x>',[line],{cues:[{start:0,end:1155}],mp3:Buffer.from('audio')});
  assert.equal((html.match(/<script>/gu)??[]).length,1);
  assert.ok(!html.includes('<img')&&!html.includes('</script> &'));
  assert.match(html,/default-src 'none'/u);
  assert.ok(html.includes('One\n\n--&gt; &lt;script&gt;never()'));
  const vtt=Buffer.from(html.match(/data:text\/vtt;charset=utf-8;base64,([^"]+)/u)[1],'base64').toString();
  assert.equal(vtt,'WEBVTT\n\n00:00:00.000 --> 00:00:01.155\nOne --&gt; &lt;script&gt;never()&lt;/script&gt; &amp; &lt;b&gt;two&lt;/b&gt;\n');
});
