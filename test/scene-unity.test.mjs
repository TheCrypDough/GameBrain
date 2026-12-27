import assert from 'node:assert/strict';
import {test} from 'node:test';
import {execFile} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {stagedProject,checkEditorAccess,checkApprovedContent} from './fixtures/staged-editor.mjs';
import {trace} from '../src/story-lab/rehearsal.mjs';
import {editorTarget} from '../src/engine-releases.mjs';
import {unityDesktopPlan} from '../src/unity-desktop.mjs';
import {evaluateUnityReport} from '../src/editor-tests.mjs';

const asset='project/Assets/GameBrain/';
const data=asset+'SceneData/';
const run=promisify(execFile);
const powershell=process.env.GAMEBRAIN_TEST_PWSH||(process.platform==='win32'&&'pwsh.exe');

const project=(t,custom)=>stagedProject(t,'unity',custom);

test('the Unity kit needs a current approval for this staged take and this project',t=>checkEditorAccess(t,'unity'));

for(const custom of [false,true])test('the Unity ZIP carries approved data and fixed build instructions for '+(custom?'a custom room':'the moving boats'),async t=>{
  const result=await project(t,custom);
  const {files,workspace}=result;
  checkApprovedContent(result,custom,data);
  const settings=JSON.parse(files['project/gamebrain-unity.json']);
  assert.equal(settings.testSuite,'GameBrain.Story.Tests.StoryChecks');
  assert.equal(settings.testPlatform,'EditMode');
  assert.match(files[asset+'Tests/StoryChecks.cs'].toString(),/public void BothPaths/u);
  assert.ok(files[asset+'Runtime/StoryPlayer.cs'].toString().includes('richText = false'));
  assert.ok(files['README.md'].includes(editorTarget('unity').version));
  const platform=custom?'linux':'windows',plan=await unityDesktopPlan(workspace,platform);
  assert.equal(plan.version,editorTarget('unity').version);
  const args=plan.commands.build[0].args;
  assert.equal(args[args.indexOf('-executeMethod')+1],'GameBrain.Story.Editor.StoryProject.BuildDesktop');
  assert.equal(args[args.indexOf('-gamebrainOutput')+1],custom?'{output}/Game.x86_64':'{output}/Game.exe');
  const folder=join(workspace,'ProjectSettings');
  await writeFile(join(folder,'GameBrainSceneBuild.json'),'{"schema":1,"recipe":"custom"}');
  await assert.rejects(unityDesktopPlan(workspace,platform),/supported GameBrain scene/u);
  await writeFile(join(folder,'GameBrainEnvironmentBuild.json'),'{}');
  await assert.rejects(unityDesktopPlan(workspace,platform),/one GameBrain desktop/u);
});

const probe=`using System;
using GameBrain.Story;
public static class Probe
{
    public static void Run(StoryData data)
    {
        var c = new StoryClock(data);
        var s = data.scene;
        int events = 0;
        c.Decided += result => events++;
        foreach (var path in new[] { "film", "play", "skip" })
        foreach (var side in path == "film" ? new[] { s.film } : new[] { "left", "right" })
        {
            events = 0;
            c.Begin(path != "film");
            if (c.Result != null || c.Choose(side) || c.Caption != s.opening) throw new Exception("reset");
            c.Pause(true);
            c.Tick(100000);
            if (c.Frame != 0) throw new Exception("pause");
            c.Pause(false);
            if (path == "skip") c.Skip();
            else for (int i = 0; i < s.handoff; i++)
            {
                if (c.Frame != i || c.View != data.shots.opening[i] ||
                    c.Caption != (i < s.reveal ? s.opening : s.line)) throw new Exception("opening");
                c.Tick(1);
            }
            if (path != "film")
            {
                c.Tick(int.MaxValue);
                if (c.Frame != s.handoff || !c.Waiting || c.View != data.control || events != 0 ||
                    c.Caption != (path == "skip" ? s.reminder : s.line) || c.Clue != s.clue ||
                    c.Choose("other") || !c.Choose(side)) throw new Exception("handoff");
            }
            c.Skip();
            if (c.Choose(side) || c.Result.Branch != side || c.Result.Skipped != (path == "skip"))
                throw new Exception("decision");
            var pathFrames = side == "left" ? data.shots.left : data.shots.right;
            for (int i = 0; i < pathFrames.Length; i++)
            {
                if (c.View != pathFrames[i] || c.Clue != (i < s.reaction ? s.echo : "") ||
                    c.Caption != (i < s.reaction ? (side == "left" ? s.leftReply : s.rightReply) : c.Result.Later))
                    throw new Exception("path");
                c.Tick(1);
            }
            if (!c.Ended || c.Running || events != 1 || c.View != pathFrames[pathFrames.Length - 1])
                throw new Exception("end");
            Console.WriteLine(path + " " + c.Result.Branch + " " + c.Duration);
        }
        c.Begin(true);
        c.Tick(int.MaxValue);
        if (!c.Waiting) throw new Exception("long tick");
        c.Begin(false);
        c.Tick(int.MaxValue);
        if (!c.Ended || c.Result.Branch != s.film) throw new Exception("long film");
        c.Begin(false);
        for (int i = 0; i < 4; i++) c.Next();
        if (!c.Ended) throw new Exception("next beat");
    }
}`;

// Compile and run the exact C# timekeeper in the ZIP independently of the
// graphics editor. This cannot certify prefab import, the UI or the build.
test('the exported C# clock matches every frame, both actions, the film, Skip and replay',{skip:!powershell},async t=>{
  const {workspace,root,take}=await project(t);
  const code=join(workspace,'Assets','GameBrain');
  await writeFile(join(root,'Probe.cs'),probe);
  const {stdout}=await run(powershell,['-NoProfile','-NonInteractive','-Command',[
    "$ErrorActionPreference='Stop'",
    'Add-Type -Path ($env:GB_PROBE_FILES | ConvertFrom-Json)',
    '$options=[System.Text.Json.JsonSerializerOptions]::new()',
    '$options.IncludeFields=$true',
    '$cut=[System.Text.Json.JsonSerializer]::Deserialize([IO.File]::ReadAllText($env:GB_CUT),[GameBrain.Story.StoryData],$options)',
    '[Probe]::Run($cut)'
  ].join(';')],{cwd:root,windowsHide:true,timeout:45000,env:{...process.env,
    GB_PROBE_FILES:JSON.stringify([join(root,'Probe.cs'),join(code,'Runtime','StoryClock.cs')]),
    GB_CUT:join(code,'SceneData','story.json')}});
  const routes=[trace(take.scene,'film'),...['play','skip'].flatMap(mode=>['left','right'].map(side=>trace(take.scene,mode,side)))];
  const {handoff,reaction,payoff}=take.scene;
  assert.deepEqual(stdout.trim().split(/\r?\n/u),routes.map(r=>r.path+' '+r.branch+' '+(handoff+reaction+payoff)));
});

const unity=process.env.GAMEBRAIN_TEST_SCENE_UNITY;
test('the installed Unity editor runs the downloaded Edit Mode suite',{skip:!unity},async t=>{
  const {workspace,root,files}=await project(t);
  const {testSuite}=JSON.parse(files['project/gamebrain-unity.json']);
  const report=join(root,'result.xml');
  await run(unity,['-batchmode','-nographics','-projectPath',workspace,'-runTests','-testPlatform','EditMode',
    '-testFilter',testSuite,'-testResults',report,'-logFile',join(root,'check.log')],{timeout:420000,windowsHide:true});
  const verdict=evaluateUnityReport(await readFile(report,'utf8'),testSuite);
  assert.ok(verdict.passed>=5);
});
