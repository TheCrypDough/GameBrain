import {StudioError} from '../studio-fields.mjs';
import {streamLibraryZip} from '../library-zip.mjs';

const editorName={glb:'models',usd:'stage',blender:'blender'};

export function locationDocuments(kit,blender){
  const {location,film,geometry,collision,light,stage}=kit;
  const notes=[
    '# Walkthrough','',
    'Start with a copy. This is the whole editable virtual location. Check all floors before passing it on.',
    'It includes the camera, geometry and built-in materials. No photos, reference scans, dialogue or soundtrack.',
    '',
    '## Scene','',
    'Open layout.glb for '+geometry.objects+' visual objects and the Walkthrough camera. Import collision.glb separately at the same origin for '+collision.objects+' hidden proxies. Keep only the first file visible.',
    'The camera uses a 16:9 frame. Play '+film.frames.length+' pictures at 24 fps. The first picture is at zero seconds. The last key is at '+((film.frames.length-1)/24).toFixed(6)+' seconds.',
    'The light reference is '+light.time+'. Refer to layout.json for light, camera and lens keys, source geometry and file checksums. The GLB holds no light rig.',
    '',
    '## Floors','',
    'Engine units are metres, X east, Y up, Z south. Drawing points use east and north. A point on a floor becomes (east, base, −north).',
    ...location.levels.map((l,i)=>'- Level '+(i+1)+' · '+l.base.toFixed(3)+' m · '+l.floors.length+' slabs · '+l.props.length+' furnishings'),
    '',
    'Object names start with level-1-, level-2- and so on. Ceilings have their own pivots. Each flight connects the level of the same number to the one above.',
    'Collision is a separate reference. Use triangle collision for concave slabs and openings. Each flight has a smooth ramp and three guards. Review the capsule, slope limit and contact margins in your engine. Edits to visible geometry do not update the proxies.',
    '',
    'These are virtual dimensions. Check scale, surfaces, emissive lights and the walk before production.'
  ];
  if(blender)notes.splice(4,0,'','## Blender '+blender,'',
    'Open native/layout.blend. Select Walkthrough and press Numpad 0 to use the camera. Frame 1 is the first picture.',
    'Expand Geometry for a separate collection per level and one for Stairs. Collision is hidden in both viewport and render. The scene uses metres, X east, Y north, Z up. The textures are packed.',
    ...(kit.fill.length?['Toggle Stair fill to adjust the soft lights above the treads. These are artist lights, separate from the visible objects.']:[]),
    'For a new angle, duplicate the camera and its action before moving keyframes. Save a separate .blend.');
  if(stage)notes.push('','## OpenUSD','',
    'Keep the Stage folder and relative paths together. Open Unreal/Stage/Walkthrough.usda and inspect Collision.usda separately. They reference the same Shot.usda and use centimetres, X north, Y west, Z up.',
    'For Unreal '+stage.target+', the optional SetStudy.uproject requests USD Importer. In an empty level, open the visual layer with the USD Stage panel. Expect X north, Y east and Z up after axis conversion.',
    'Check frame 0 and frame '+stage.last+' on the Walkthrough camera and verify each opening before setting up gameplay. The stage files do not include a cooked map.');
  return {'README.md':notes.join('\n')+'\n'};
}

export async function sendLocationKit({p,id,key,fields,store,response,check},{build,turn,writer,native,libraryFiles}){
  const {editor,quality,confirm}=fields;
  if(!Object.hasOwn(editorName,editor)||!['blockout','fast','full'].includes(quality)||confirm!=='yes')
    throw new StudioError('Choose the editor and detail, then review the full location.');
  if(editor==='blender'&&!writer)throw new StudioError('Enable Blender on the Studio host or choose GLB.',409);
  const walk=store.locationWalks.open(p,id,key);
  const recheck=()=>{
    check();
    if(response.destroyed||store.locationWalks.open(p,id,key).digest!==walk.digest)
      throw new StudioError('Reopen the saved route and check the location.',409);
  };
  const done=await turn('location',p,key);
  try{
    recheck();
    const documents=await build({location:walk.clean,fields:walk.fields,quality,stage:editor==='usd'});
    recheck();
    const blender=editor==='blender'?await native(documents,recheck,{}):null;
    Object.assign(documents,locationDocuments(JSON.parse(documents['layout.json']),blender));
    const filename='location-'+editorName[editor]+'-route-'+walk.version+'.zip';
    return await streamLibraryZip(response,libraryFiles,{filename,documents,files:[],timestamp:walk.created,recheck});
  }catch(error){
    if(error instanceof StudioError||response.headersSent||response.destroyed)throw error;
    throw new StudioError('The set could not be exported. Try Lightweight or check the tools and free space on the Studio host.',409);
  }finally{done();}
}
