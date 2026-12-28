export const surfaces={
  classic:'Geometric hills',
  grove:'Coastal forest',
  autumn:'Autumn highlands',
  alpine:'Snow country',
  mesa:'Red sandstone',
  lunar:'Luminous grove'
};

// Shore, low vegetation, high vegetation and two cliff colors, followed by
// four canopy pigments, the snow line in metres and exposed rock contrast.
export const habitat={
  grove:['eed69d','327261','c6c56b','50555d','b9ada6','184638','528254','659448','bdd051',72,.32],
  autumn:['eab880','746632','e7ad55','53444d','d89363','364c3f','90843a','c43e1a','ffb738',91,.46],
  alpine:['b5c4c5','526967','cad1c2','3e4655','9bb1c5','183a41','466869','90acba','f3f7fe',9,.38],
  mesa:['ffd39b','9e4a30','f1ab62','82332e','f29255','4e5844','889250','94a056','dec055',310,.85],
  lunar:['64f8d6','422552','9356bc','172537','495c9c','14456b','41d8db','d341cb','ffbc89',310,.75]
};

export function readSurface(file){
  const key=file.surface===undefined?'classic':file.surface;
  if(typeof key!=='string'||!Object.hasOwn(surfaces,key))throw new Error('Choose an available landscape surface.');
  return key;
}

// Omit the optional field on unchanged versions from before surface editing.
export function surfaceData(file){
  const surface=readSurface(file);
  return surface==='classic'?{}:{surface};
}
