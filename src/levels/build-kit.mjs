import {readFile} from 'node:fs/promises';
import {levelKind} from './kinds.mjs';
import {challenges} from '../rule-lab/starter.mjs';

// No creator text, local paths or signing material in a preset. A Godot
// worker still needs the extracted folder and its own mission permission.
function presets(names,genre){
  const targets=[
    ['Windows Desktop','Windows Desktop','binary_format/embed_pck=false'],
    ['Linux Desktop','Linux','binary_format/embed_pck=false'],
    ['macOS','macOS',`application/name="GameBrain ${genre}"
application/bundle_identifier="org.example.gamebrain.${genre}"
codesign/codesign=1`],
    ['Web','Web',`variant/thread_support=false
variant/extensions_support=false
progressive_web_app/enabled=false`]
  ];
  return targets.map(([name,platform,options],i)=>`[preset.${i}]

name="${name}"
platform="${platform}"
runnable=true
export_filter="all_resources"
include_filter="${names.join(',')}"
exclude_filter="smoke.gd,gamebrain-godot.json"
encrypt_pck=false
encrypt_directory=false

[preset.${i}.options]

${options}
`).join('\n');
}

async function script(name){
  return (await readFile(new URL('./kit/'+name,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');
}

export async function withGameBuilds(files,genre){
  if(!levelKind(genre)&&!Object.hasOwn(challenges,genre))throw new Error('Choose a starter game.');
  const marker='GameBrain '+genre+' ready.';
  files['godot/project.godot']+='\n[autoload]\nGameBrainStartup="*res://Ready.gd"\n';
  const data=Object.keys(files).filter(k=>/^godot\/[a-z]+\.json$/u.test(k)).map(k=>k.slice(6));
  files['godot/export_presets.cfg']=presets(data,genre);
  files['godot/gamebrain-godot.json']=JSON.stringify({smokeScript:'smoke.gd',startupMarker:marker},null,2)+'\n';
  const movie=files['godot/Cutscenes.gd']?(files['godot/films.json']?'films.json':'course.json'):'';
  files['godot/Ready.gd']=(await script('Ready.gd')).replace('@@GAME@@',genre).replace('@@MARKER@@',marker)
    .replace('@@FILM@@',movie);
  files['godot/smoke.gd']=await script('smoke.gd');
  files['README.md']+=`
## Build a player

Open godot/project.godot in Godot 4.8 and let the assets import. Install matching export templates. Try F5 before making a build. Under Project → Export choose Linux Desktop, Windows Desktop, macOS or Web. Put the complete export in a separate, empty directory. Keep the program with its pack file. Serve a Web export over HTTP. The original index.html outside the godot folder also works offline.

For Studio checks, use the extracted godot folder as the project workspace. Use smoke.gd after import. The packaged startup line is “${marker}” Check the first move and the return from any scenes on your target. The macOS bundle ID is a placeholder. Set your own before distribution. Test each target and review rights, credits and signing before release.
`;
  return files;
}
