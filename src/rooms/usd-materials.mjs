import {tuple} from './usd-shot.mjs';

function texture(label,file,path,scale,normal=false){
  return `
    def Shader "${label}" {
      uniform token info:id = "UsdUVTexture"
      asset inputs:file = @./maps/${file}.png@
      token inputs:sourceColorSpace = "${normal?'raw':'sRGB'}"
      token inputs:wrapS = "repeat"
      token inputs:wrapT = "repeat"
      float2 inputs:st.connect = <${path}/UV.outputs:result>
      float4 inputs:scale = ${tuple([...scale,1])}${normal?'\n      float4 inputs:bias = (-1, -1, -1, 0)':''}
      float3 outputs:rgb
    }`;
}

function look(name,{pbrMetallicRoughness:pbr,emissiveFactor},rgb,map){
  const path='/Studio/Looks/'+name;
  const normal=map('normal');
  const diffuse=map('diffuse');
  const opacity=pbr.baseColorFactor?.[3]??1;
  const surface=[
    'color3f inputs:diffuseColor = '+tuple(rgb),
    'float inputs:roughness = '+pbr.roughnessFactor,
    'float inputs:metallic = '+pbr.metallicFactor,
    'float inputs:opacity = '+opacity,
  ];
  if(diffuse)surface.push(`color3f inputs:diffuseColor.connect = <${path}/Albedo.outputs:rgb>`);
  if(normal)surface.push(`normal3f inputs:normal.connect = <${path}/Relief.outputs:rgb>`);
  if(emissiveFactor)surface.push('color3f inputs:emissiveColor = '+tuple(emissiveFactor.map(v=>v*13)));
  const uv=`
    def Shader "UV" {
      uniform token info:id = "UsdPrimvarReader_float2"
      string inputs:varname = "st"
      float2 outputs:result
    }`;
  return `
  def Material "${name}" {
    token outputs:surface.connect = <${path}/Surface.outputs:surface>
    def Shader "Surface" {
      uniform token info:id = "UsdPreviewSurface"
      ${surface.join('\n      ')}
      token outputs:surface
    }${diffuse||normal?uv:''}${diffuse?texture('Albedo',diffuse,path,rgb):''}${normal?texture('Relief',normal,path,[2,2,2],true):''}
  }
`;
}

// Several finishes share the same maps, and a bookcase can have a
// different tint per book. Group those faces without duplicating the mesh.
export function looks(data){
  const materials=new Map();
  function material(slot,rgb){
    const key=slot+':'+rgb;
    const spec=data.materials[slot];
    if(!materials.has(key)){
      const name=spec.name+'_'+materials.size;
      const map=kind=>{
        const tex=kind==='normal'?spec.normalTexture:spec.pbrMetallicRoughness.baseColorTexture;
        return tex&&data.images[data.textures[tex.index].source].name;
      };
      materials.set(key,{name,body:look(name,spec,rgb,map)});
    }
    return materials.get(key).name;
  }
  function bind(slot,color,indices){
    const groups=new Map();
    const cache=new Map();
    for(let k=0;k<indices.length;k+=3){
      const key=indices[k];
      if(!cache.has(key))cache.set(key,material(slot,color(key)));
      const name=cache.get(key);
      if(!groups.has(name))groups.set(name,[]);
      groups.get(name).push(k/3);
    }
    const ref=name=>'rel material:binding = </Studio/Looks/'+name+'>';
    if(groups.size===1)return ref(groups.keys().next().value);
    return 'uniform token subsetFamily:materialBind:familyType = "partition"\n'+
      Array.from(groups,([name,faces])=>`
      def GeomSubset "Tint_${name}" (
        prepend apiSchemas = ["MaterialBindingAPI"]
      ) {
        uniform token elementType = "face"
        uniform token familyName = "materialBind"
        int[] indices = [${faces}]
        ${ref(name)}
      }`).join('\n');
  }
  return {bind,body:()=>'def Scope "Looks" {\n'+Array.from(materials.values(),m=>m.body).join('')+'}\n'};
}
