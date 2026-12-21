import {editorTarget} from '../engine-releases.mjs';
import {cm,normal,tuple,header,shotLayer} from './usd-shot.mjs';
import {looks} from './usd-materials.mjs';

// Only the two freshly packed internal GLBs reach this reader. The layout
// writer emits tightly packed float vectors and 16/32-bit triangle indices.
function buffers({glb,data}){
  const start=28+glb.readUInt32LE(12);
  function view(i){
    const {byteOffset,byteLength}=data.bufferViews[i];
    return glb.subarray(start+byteOffset,start+byteOffset+byteLength);
  }
  function vec(i,size=3){
    const bytes=view(data.accessors[i].bufferView);
    return j=>{
      const offset=j*size*4;
      const v=[bytes.readFloatLE(offset),bytes.readFloatLE(offset+4)];
      if(size===3)v.push(bytes.readFloatLE(offset+8));
      return v;
    };
  }
  function indices(i){
    const {bufferView,componentType,count}=data.accessors[i],src=view(bufferView);
    return Array.from({length:count},(_,j)=>componentType===5123?src.readUInt16LE(j*2):src.readUInt32LE(j*4));
  }
  return {vec,view,indices};
}

const token=id=>id.replaceAll('-','_');
const api='prepend apiSchemas = ';
const stage='Unreal/Stage/';
const meshApi=api+'["MaterialBindingAPI"]',physicsApi=api+'["PhysicsCollisionAPI", "PhysicsMeshCollisionAPI"]';

function mesh(doc,reader,prim,index,visual){
  const {attributes:a}=prim;
  const pos=doc.accessors[a.POSITION];
  const faces=reader.indices(prim.indices);
  const tuples=(read,convert)=>Array.from({length:pos.count},(_,j)=>tuple(convert(read(j)))).join(', ');
  const low=cm(pos.min),high=cm(pos.max);
  const bounds=f=>tuple(low.map((v,i)=>f(v,high[i])));
  // glTF V starts at the top of an image, USD's st starts at the bottom.
  // The glTF importer also converts V. Both use +Y normal textures.
  // check-room-stage.py compares the two imported bases and texels.
  const properties=visual?`normal3f[] normals = [${tuples(reader.vec(a.NORMAL),normal)}] (
        interpolation = "vertex"
      )
      texCoord2f[] primvars:st = [${tuples(reader.vec(a.TEXCOORD_0,2),([u,v])=>[u,1-v])}] (
        interpolation = "vertex"
      )
      ${visual.bind(prim.material,reader.vec(a.COLOR_0),faces)}`:
    `bool physics:collisionEnabled = true
      uniform token physics:approximation = "none"
      bool doubleSided = true`;
  return `
    def Mesh "Part_${index}" (
      ${visual?meshApi:physicsApi}
    ) {
      uniform token subdivisionScheme = "none"
      float3[] extent = [${bounds(Math.min)}, ${bounds(Math.max)}]
      point3f[] points = [${tuples(reader.vec(a.POSITION),cm)}]
      int[] faceVertexCounts = [${'3,'.repeat(faces.length/3-1)}3]
      int[] faceVertexIndices = [${faces}]
      ${properties}
    }`;
}

function layer(files,source,film,name){
  const {data,report}=source,reader=buffers(source);
  const visual=report.collision?null:looks(data);
  for(const {name,bufferView} of data.images||[]){
    files[stage+'maps/'+name+'.png']=Buffer.from(reader.view(bufferView));
  }
  const chunks=[Buffer.from(header(film))];
  for(const node of data.nodes){
    if(node.mesh===undefined)continue;
    const owner=node.extras.owner||node.name;
    const objects=data.meshes[node.mesh].primitives.map((p,i)=>mesh(data,reader,p,i,visual));
    chunks.push(Buffer.from(`
  def Xform "${token(node.name)}" {
    custom string gamebrain:owner = "${owner}"
    double3 xformOp:translate = ${tuple(cm(node.translation))}
    uniform token[] xformOpOrder = ["xformOp:translate"]
    ${objects.join('\n')}
  }
`));
  }
  if(visual)chunks.push(Buffer.from(visual.body()));
  chunks.push(Buffer.from('}\n'));
  files[stage+name+'.usda']=Buffer.concat(chunks);
}

export function addStage(files,visual,collision,manifest){
  // Bound conversion work separately from the binary engine kit.
  if(visual.report.vertices+collision.report.vertices>320_000)throw new RangeError('Stage vertex limit');
  const target=editorTarget('unreal').version;
  const project={FileVersion:3,EngineAssociation:target.split('.').slice(0,2).join('.'),
    Category:'Film',Description:'Private USD scene study',Plugins:[{Name:'USDImporter',Enabled:true}]};
  files['Unreal/SetStudy.uproject']=Buffer.from(JSON.stringify(project,null,2)+'\n');
  files['Unreal/.gdignore']=Buffer.alloc(0);
  files[stage+'Shot.usda']=Buffer.from(shotLayer(manifest));
  layer(files,visual,manifest.film,'Walkthrough');
  layer(files,collision,manifest.film,'Collision');
  return {target,units:'centimetres',axes:['north','west','up'],first:0,last:Math.max(0,manifest.film.frames.length-1)};
}
