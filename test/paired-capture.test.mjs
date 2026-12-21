import test from 'node:test';
import assert from 'node:assert/strict';
import {aligned,defaults} from '../src/splats/align.mjs';
import {decode} from '../src/splats/input.mjs';
import {combine} from '../src/splats/combine.mjs';
import {localFrame} from '../src/survey/passage.mjs';
import {placeSplats} from '../src/survey/frame.mjs';

const id=[[1,0,0],[0,1,0],[0,0,1]];
const base={rows:id,origin:[0,0,0],scale:1,metric:true};
const cut={x:0,z:0,nx:0,nz:-1};
function source(at,degree=0){
  const points=Float32Array.from(at.flatMap(([x,y,z,a=.83])=>[x,y,z,.25,.07,.13,.5,-.5,.5,.5,.6,.35,.92,a]));
  return {degree,points,...degree&&{color:Float32Array.from({length:at.length*3*(degree+1)**2},(_,i)=>.39*Math.sin(1+i))}};
}
function approx(a,b,eps=2e-5){
  assert.equal(a.length,b.length);
  for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<eps,[i,a[i],b[i]].join(' '));
}

test('one right-handed frame carries both camera bases, centers and oriented footprints into the joined doorway',()=>{
  const anchor={...base,origin:[1,2,3],scale:1.7,rows:[[0,.8,.6],[0,.6,-.8],[-1,0,0]]};
  const moved=localFrame(anchor,{from:[3,4],to:[2,1],turn:90});
  const b=source([[5,2,3],[6,3,3]]),a=source([[1,2,-2],[2,1,2]]);
  const original=placeSplats(aligned(b.points,defaults),anchor);
  const expected=placeSplats(aligned(b.points,defaults),moved);
  for(let i=0;i<expected.length;i+=4){
    const point=i%16===0;
    approx(expected.slice(i,i+4),[original[i+2]+(point?6:0),original[i+1],-original[i]+(point?2:0),original[i+3]]);
  }
  const {bytes,kept}=combine([a,b],[base,moved],cut);
  const model=decode(bytes,'view.ply');
  assert.deepEqual(kept,[1,2]);
  assert.equal(model.count,3);
  const data=placeSplats(aligned(model.points,defaults),base);
  approx(data.slice(16),expected);
});
test('the seam takes each side once and exports no input header, rejected side or invisible points',()=>{
  const a=source([[1,1,0],[2,2,-3],[77,77,77],[4,0,-.1,.001]]);
  const b=source([[5,1,0],[88,3,-93],[6,2,.4]]);
  const {bytes,kept}=combine([a,b],[base,base],cut);
  assert.deepEqual(kept,[2,1]);
  const {points,degree}=decode(bytes,'v.ply');
  assert.equal(degree,0);
  assert.deepEqual([...points.filter((_,i)=>i%14===0)],[1,2,6]);
  assert.throws(()=>combine([a,source([[1,1,-2]])],[base,base],cut),/empty|no visible/i);
});

test('the display budget keeps a minority side and samples the rest deterministically',()=>{
  const a=source(Array.from({length:120000},(_,i)=>[i/1000,.5,-.9]));
  const b=source([[51,11,7]]);
  const {bytes,kept}=combine([a,b],[base,base],cut);
  assert.deepEqual(kept,[119999,1]);
  const {points}=decode(bytes,'v.ply');
  assert.equal(points.at(-12),7);
  assert.equal(points.length,14*120000);
});

function shade({color,degree},n,[x,y,z]){
  const xx=x*x,yy=y*y,zz=z*z;
  const factors=[1,-.488602512*y,.488602512*z,-.488602512*x,
    1.09254843*x*y,-1.09254843*y*z,.315391565*(2*zz-xx-yy),-1.09254843*x*z,.546274215*(xx-yy),
    -.59004359*y*(3*xx-yy),2.890611443*x*y*z,-.457045799*(4*zz-xx-yy)*y,.373176333*z*(2*zz-3*(xx+yy)),
    -.457045799*(4*zz-xx-yy)*x,1.445305721*z*(xx-yy),-.59004359*x*(xx-3*yy)];
  const count=(degree+1)**2;
  return [0,1,2].map(k=>factors.slice(0,count).reduce((v,f,i)=>v+f*color[3*(n*count+i)+k],0));
}

test('the colour seen at the same physical angle survives different poses, bands and a constant-colour capture',()=>{
  for(const degree of [1,2,3]){
    const a=source([[1,0,-1]],degree);
    const b=source([[-2,0,1.4]],degree-1);
    const first={...base,rows:[[0,1,0],[0,0,1],[1,0,0]].map((r,i)=>i?r.map(v=>-v):r)};
    const other=localFrame({...base,origin:[1.6,.64,-2.3]},{from:[1,4],to:[-1,-4],turn:-33});
    const merged=decode(combine([a,b],[first,other],cut).bytes,'view.ply');
    assert.equal(merged.degree,degree);
    for(let i=0;i<101;i++){
      const h=i/51-.98,a0=i*2.399,q=Math.sqrt(1-h*h),v=[q*Math.cos(a0),q*Math.sin(a0),h];
      for(const [n,f,src] of [[0,first,a],[1,other,b]]){
        const d=[0,1,2].map(k=>v.reduce((sum,x,i)=>sum+x*f.rows[i][k],0));
        approx(shade(merged,n,v),src.degree?shade(src,0,d):src.points.slice(10,13),.000002);
      }
    }
  }
});
