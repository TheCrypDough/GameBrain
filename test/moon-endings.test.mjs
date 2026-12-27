import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {copyFile,mkdtemp,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {blenderSceneWriter} from '../src/blender-scene.mjs';

const blender=process.env.GAMEBRAIN_TEST_BLENDER;
const script=fileURLToPath(new URL('../src/moon/endings.py',import.meta.url));
const cases=[
  ['stitch','Stitch the moon back',[0,35,60],[100,65,0]],
  ['sky','Give it the sky',[23,24,143],[44,0,74]]
];

test('an earlier edit in the background process prevents the harbor builder from clearing the scene',
  {skip:!blender,timeout:45000},async t=>{
    const build=await mkdtemp(join(tmpdir(),'gb-harbor-dirty-'));
    t.after(()=>rm(build,{recursive:true,force:true,maxRetries:3}));
    const prepare=fileURLToPath(new URL('../src/blender/private-scene.py',import.meta.url));
    await assert.rejects(promisify(execFile)(blender,
      ['--background','--factory-startup','--disable-autoexec','--python-exit-code','1',
        '--python',prepare,'--python-expr','import bpy; bpy.ops.mesh.primitive_cube_add()',
        '--python',script,'--','--ending','sky','--out',join(build,'set')],
      {cwd:build,windowsHide:true,timeout:40000}),
    error=>error.code===2&&error.stderr.includes('fresh Blender background'));
    assert.deepEqual(await readdir(build),[]);
  });

for(const [ending,title,starts,levels] of cases){
  test('reopen the editable harbor away from the original pictures and sounds · '+title,
    {skip:!blender,timeout:170000},async t=>{
    const build=await mkdtemp(join(tmpdir(),'gb-harbor-build-'));
    t.after(()=>rm(build,{recursive:true,force:true,maxRetries:3}));
    const moved=await mkdtemp(join(tmpdir(),'gb-harbor-reopen-'));
    t.after(()=>rm(moved,{recursive:true,force:true,maxRetries:3}));
    const out=join(build,'set');
    const path=join(out,title+'.blend');
    const write=blenderSceneWriter(blender,script);
    const parameters=['eye','window','boat'].flatMap((name,i)=>[
      '--'+name,String(starts[i]-[0,24,60][i]),String(levels[i])
    ]);
    const version=await write(build,path,['--ending',ending,'--out',out,...parameters]);
    assert.ok(version);
    const bytes=await readFile(path);
    for(const folder of [build,out,fileURLToPath(new URL('../src/moon',import.meta.url))]){
      assert.ok(!bytes.includes(folder)&&!bytes.includes(folder.replaceAll('\\','/')));
    }
    await copyFile(path,join(moved,'Moved.blend'));
    const inspection=`ending="${ending}"\nstarts=${JSON.stringify(starts)}\nlevels=${JSON.stringify(levels)}\n`+check;
    const {stdout}=await promisify(execFile)(blender,['--background','--factory-startup','--disable-autoexec','--threads','2',
      'Moved.blend','--python-exit-code','1','--python-expr',inspection],{cwd:moved,timeout:40000,windowsHide:true});
    assert.match(stdout,/Verified the harbor/);
  });
}

const check=`
import bpy
from math import pi
s = bpy.context.scene
assert (s.frame_start, s.frame_end, s.render.fps, s.render.fps_base)==(0,143,24,1.)
assert (s.render.resolution_x,s.render.resolution_y)==(1080,1920)
assert s.name==("Give it the sky" if ending=="sky" else "Stitch the moon back")
assert not bpy.data.libraries
assert not s.render.use_sequencer
assert set(bpy.utils.blend_paths(absolute=False,packed=True))=={"//%s-%d.wav"%(ending,i+1) for i in range(3)}
assert list(s["Sound starts"])==starts and list(s["Levels (%)"])==levels
editor=s.sequence_editor
strips=editor.strips if hasattr(editor,"strips") else editor.sequences
assert len(strips)==3
for i,track in enumerate(sorted(strips,key=lambda x:x.channel)):
    assert track.sound.packed_file
    assert track.sound.packed_file.data[:4]==b"RIFF"
    assert len(track.sound.packed_file.data)==44+[24,36,84][i]*8000
    first=track.left_handle if hasattr(track,"left_handle") else track.frame_final_start
    last=track.right_handle if hasattr(track,"right_handle") else track.frame_final_end
    assert first==starts[i] and last==[24,60,144][i]
    assert (levels[i]==0)==track.mute
    if levels[i]:assert abs(levels[i]/100-track.volume)<.00001
cuts=sorted((m.frame,m.camera) for m in s.timeline_markers if m.camera)
assert [f for f,_ in cuts]==[0,24,60] and len({c.name for _,c in cuts})==3
for f in (0,23,24,59,60,143):
    s.frame_set(f)
    assert s.camera==next(cam for first,cam in reversed(cuts) if f>=first)
s.frame_set(60)
boat=bpy.data.objects["Post boat"]
first=boat.matrix_world.translation.copy()
s.frame_set(143)
assert (boat.matrix_world.translation-first).length>1
if ending=="sky":
    assert abs(boat.rotation_euler.z)<.2
else:
    assert abs(boat.rotation_euler.z+pi)<.2
assert "F60" in bpy.data.texts["Start here"].as_string()
print("Verified the harbor")
`;
