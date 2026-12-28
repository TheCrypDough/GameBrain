import {readFile} from 'node:fs/promises';

// Static source only. This endpoint never accepts paths or reads project files.
const player=['project.godot','World.tscn','World.gd','Explorer.gd','Conditions.gd','Opening.gd','README.md','export_presets.cfg'];
const weather=['sampler.gd','water.gdshader','water-surface.gdshaderinc'];
export async function landscapeRuntime(){
  const files=await Promise.all([...player,...weather].map(async name=>{
    const folder=player.includes(name)?'./godot/':'../environment/godot/';
    const source=await readFile(new URL(folder+name,import.meta.url),'utf8');
    return [name,source.replace(/\r\n?/gu,'\n')];
  }));
  return Object.fromEntries(files);
}
