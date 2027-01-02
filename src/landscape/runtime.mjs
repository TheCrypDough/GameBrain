import {readFile} from 'node:fs/promises';

// Static source only. This endpoint never accepts paths or reads project files.
const player=['project.godot','World.tscn','World.gd','Explorer.gd','Traveller.gd','RouteHud.gd','Conditions.gd','Snow.gd','Snow.gdshader','Opening.gd','README.md','export_presets.cfg'];
const weather=['sampler.gd','water.gdshader','water-surface.gdshaderinc'];
export async function landscapeRuntime(){
  const files=await Promise.all([...player,...weather].map(async name=>{
    const folder=player.includes(name)?'./godot/':'../environment/godot/';
    const source=await readFile(new URL(folder+name,import.meta.url),'utf8');
    return [name,source.replace(/\r\n?/gu,'\n')];
  }));
  return Object.fromEntries(files);
}

// A portable archive receives exactly this builder and its instructions.
// Never read an executable, a source directory or a project from a request.
export async function blenderRuntime(){
  const prepare=await readFile(new URL('../blender/private-scene.py',import.meta.url),'utf8');
  const files={'private-scene.py':prepare.replace(/\r\n?/gu,'\n')};
  for(const name of ['build_landscape.py','README.md']){
    const source=await readFile(new URL('./blender/'+name,import.meta.url),'utf8');
    files[name]=source.replace(/\r\n?/gu,'\n');
  }
  return files;
}
