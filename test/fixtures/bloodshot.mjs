import assert from 'node:assert/strict';
import {buffer} from 'node:stream/consumers';
import yauzl from 'yauzl';

export const previewSettings={
  executable:process.env.GAMEBRAIN_TEST_BLOODSHOT_HOST??process.env.GAMEBRAIN_TEST_BLOODSHOT,
  distro:process.env.GAMEBRAIN_TEST_BLOODSHOT_WSL,user:process.env.GAMEBRAIN_TEST_BLOODSHOT_WSL_USER
};

export async function openZip(res,crew=false){
  if(res.status!==200)assert.fail((await res.text()).slice(-680));
  assert.equal(res.headers.get('content-type'),'application/zip');
  assert.match(res.headers.get('cache-control'),/no-store/);
  const bytes=Buffer.from(await res.arrayBuffer());
  const zip=await yauzl.fromBufferPromise(bytes,{strictFileNames:true});
  const files={};
  try{
    for await(const entry of zip.eachEntry()){
      const path=entry.fileName;
      if(!crew||!['rehearsal.json','proposal.json','Compare.md'].includes(path))
        assert.match(path,/^(?:media\/source\d{2}\.(?:mp4|webm|mp3|wav)|cut\.json|Read me\.md|captions\.(?:vtt|srt))$/u);
      assert.ok(!Object.hasOwn(files,path));
      files[path]=await buffer(await zip.openReadStreamPromise(entry));
    }
  }finally{zip.close();}
  return {files,project:JSON.parse(files['cut.json'].toString()),bytes};
}
