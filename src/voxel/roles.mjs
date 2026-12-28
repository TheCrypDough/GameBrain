import {options} from './track.mjs';

export const earlierVoxel={
  'voxel-specialist':'Choose cell dimensions, chunk boundaries and the neighboring cells to refresh.',
  'terrain-generation-specialist':'Separate seeded generation from persistent edits.',
  'world-streaming-engineer':'Order mesh replacement and unloading while the player moves.',
  'physics-engineer':'Keep collision synchronized with the visible surface.'
};
export const voxelShapes={
  'voxel-specialist':'voxelBlock',
  'terrain-generation-specialist':'voxelLand',
  'world-streaming-engineer':'voxelDraw',
  'physics-engineer':'voxelLeap'
};
function option(key,instruction){
  const [label,values]=options[key],list=values.map(String);
  return [key,label,Math.max(...list.map(v=>v.length)),instruction+' Pick '+list.join(', ')+'.',list];
}
export const voxelForms={
  voxelBlock:[
    option('paving','Choose a readable trail.'),
    option('masonry','Material for the exit arch and light plinths.'),
    ['grid','Block edit',162,'Propose one block edit and preserve a path to the next light.'],
    ['chunks','Boundary check',162,'Check the edit across a seam at x or z 16 or 32, then save and reopen.']
  ],
  voxelLand:[
    option('seed','Choose one island seed.'),
    option('biome','Select a palette for the landscape.'),
    option('relief','Choose a terrain profile.'),
    option('canopy','Set tree density.'),
    ['ridge','Landmark',152,'Identify a useful landmark and a sight line from the trail.']
  ],
  voxelDraw:[
    option('horizon','Balance distance and visible chunks in the follow camera.'),
    option('budget','Maximum new meshes each frame in play.'),
    ['cross','Streaming check',158,'Give a specific movement and look-back test for holes in a chunk seam.']
  ],
  voxelLeap:[
    option('rise','Peak above the starting surface in a two-cell jump.'),
    option('drop','Maximum safe landing below the starting surface.'),
    ['ledge','Landing check',160,'Identify a ledge that should block the walker and a jump that should work.']
  ]
};
export function voxelSetting(shape,key,value){
  if(!voxelForms[shape]?.some(row=>row[0]===key&&row[4]?.includes(value)))return null;
  return {control:key,value:typeof options[key][1][0]==='number'?Number(value):value};
}
