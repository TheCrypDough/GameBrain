// Real spherical harmonics in the viewer's channel order. The DC channel
// already includes the brightness offset and stays unchanged by rotation.
function bands([x,y,z]){
  const a=x*x,b=y*y,c=z*z;
  return [
    [-y,z,-x].map(v=>v*Math.sqrt(3/(4*Math.PI))),
    [2*x*y,-2*y*z,(3*c-1)/Math.sqrt(3),-2*x*z,a-b].map(v=>v*Math.sqrt(15/(16*Math.PI))),
    [-Math.sqrt(5/2)*y*(3*a-b),Math.sqrt(60)*x*y*z,-Math.sqrt(3/2)*y*(5*c-1),
      z*(5*c-3),-Math.sqrt(3/2)*x*(5*c-1),Math.sqrt(15)*z*(a-b),-Math.sqrt(5/2)*x*(a-3*b)]
      .map(v=>v*Math.sqrt(7/(16*Math.PI))),
  ];
}

// One small basis transform per source, independent of the point count.
// Project the rotated basis back onto each degree. Four Gauss–Legendre
// heights and eight azimuths integrate products through degree six.
export function lightRotation(rows,degree){
  const blocks=Array.from({length:degree},(_,i)=>{
    const size=2*i+3;
    return {size,start:(i+1)**2,coeff:new Float64Array(size*size)};
  });
  if(!degree)return blocks;
  for(const sign of [-1,1])for(const level of [-1,1]){
    const z=sign*Math.sqrt((3+level*2*Math.sqrt(6/5))/7);
    const w=(18-level*Math.sqrt(30))/36*Math.PI/4,r=Math.sqrt(1-z*z);
    for(let k=0;k<8;k++){
      const v=[r*Math.cos(Math.PI*k/4),r*Math.sin(Math.PI*k/4),z];
      const target=bands(v),source=bands([0,1,2].map(i=>v.reduce((sum,q,j)=>sum+q*rows[j][i],0)));
      blocks.forEach(({size,coeff},n)=>{
        for(let i=0;i<size;i++)for(let j=0;j<size;j++)
          coeff[i*size+j]+=w*target[n][i]*source[n][j];
      });
    }
  }
  return blocks;
}

// PLY stores all coefficients of one color together. The display uses RGB
// triples. Write directly into a zero-padded channel in the new PLY record.
export function writeLight(blocks,color,index,out,offset,extra){
  for(const {size,start,coeff} of blocks){
    for(let i=0;i<size;i++){
      let r=0,g=0,b=0;
      for(let j=0;j<size;j++){
        const w=coeff[i*size+j],p=index+3*(start+j);
        r+=w*color[p];g+=w*color[p+1];b+=w*color[p+2];
      }
      const at=offset+start+i-1;
      out[at]=r;out[at+extra]=g;out[at+2*extra]=b;
    }
  }
}
