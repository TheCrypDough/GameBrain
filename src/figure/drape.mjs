// One continuous, double-sided skin for each hanging panel. Keep the mesh
// on the actor root and the chain on the garment so the glTF bind matrices
// work in viewers that ignore transforms on a skinned mesh.
export function dress(T,base,torso,data){
  const {suit,fabric,trim}=data;
  const panels=[];
  const chains=6;
  function panel(name,x,y,z,length,start,end,side,spread){
    const bones=[];
    for(let i=0;i<chains;i++){
      const bone=new T.Bone();
      bone.name=name+'_'+(i+1);
      if(i)bone.position.y=-length/chains;
      else bone.position.set(x,y,z);
      (i?bones[i-1]:torso).add(bone);
      bones.push(bone);
    }
    base.updateMatrixWorld(true);
    const root=bones[0].matrixWorld;
    const points=[],colors=[],index=[],weights=[],faces=[];
    const short=suit==='scarf',split=suit==='mariner';
    const main=new T.Color(short?trim:fabric),edge=new T.Color(short?fabric:trim);
    const row=36,col=24;
    for(let r=0;r<=row;r++){
      const t=r/row;
      const w=start+(end-start)*Math.pow(t,.74);
      // Cross-fade on either side of each bend so the weave stays joined.
      const f=Math.max(0,t*chains-.5);
      const a=Math.min(Math.floor(f),chains-1),b=Math.min(a+1,chains-1);
      for(let c=0;c<=col;c++){
        const u=2*c/col-1;
        const wave=Math.sin((short?1:split?1.6:3)*Math.PI*u+.6*t);
        const folds=short? .007:split? .012:.017;
        const scallop=short? .035*u*side:split? .052*(side*u-1):.058*(u*u-1);
        const point=new T.Vector3(w*u,-t*length+scallop*t**4,
          (short? .003:.033)*u*u+folds*wave*(.4+.6*t));
        points.push(...point.applyMatrix4(root).toArray());
        const piping=c<=1||c>=col-1||r===row-1||(short?r===row-4:r===row-3);
        const mark=!short&&Math.abs(Math.abs(c-col/2)+Math.abs(r-9)-4)<1;
        const color=(piping||mark?edge:main).clone().multiplyScalar(.88+.12*wave);
        colors.push(...color.toArray());
        index.push(a,b,0,0);
        weights.push(1-(f-a),f-a,0,0);
        if(r&&c){
          const i=r*(col+1)+c;
          faces.push(i-col-2,i-col-1,i,i-col-2,i,i-1);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(index,4));
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.84});
    mat.name=name+'_Weave';
    const cloth=new T.SkinnedMesh(geo,mat);
    cloth.name=name+'_Panel';
    cloth.frustumCulled=false;
    base.add(cloth);
    cloth.bind(new T.Skeleton(bones),new T.Matrix4());
    panels.push({bones,side,spread});
  }
  if(suit==='mantle')panel('Mantle',0,.222,-.147,.76,.132,.284,0,0);
  if(suit==='scarf'){
    panel('Scarf_Long',-.042,.225,-.136,.7,.052,.069,-1,-.26);
    panel('Scarf_Short',.032,.215,-.151,.493,.041,.063,1,.17);
  }
  if(suit==='mariner'){
    for(const s of [-1,1])panel(s<0?'Coat_R':'Coat_L',s*.085,-.115,-.126,.438,.083,.132,s,.14*s);
  }
  return panels;
}

// Solve a damped bending chain in the performer's local space. Each segment
// follows the preceding one. Wind is relative to the wearer, so a travelling
// take and the in-place game clip can share the same deformation.
export function settle(T,panels,data,seconds,stride,motion,times){
  const out=[];
  const n=times.length-1;
  const frame=seconds/n,steps=Math.ceil(frame*160),dt=frame/steps;
  const [weight,stiffness]=({silk:[.66,23],twill:[1,30],wool:[1.55,38]})[data.weave??'twill'];
  for(const {bones,side,spread} of panels){
    const scarf=data.suit==='scarf',coat=data.suit==='mariner';
    const drag=(scarf?1.24:coat? .53:1)/weight;
    const wind=(data.breeze??0)*.01;
    const drive=Math.atan(stride/seconds*.36*drag);
    const chain=bones.map(()=>({x:.21,z:spread,dx:0,dz:0,values:[]}));
    const angle=new T.Euler(),q=new T.Quaternion();
    // Pre-roll the periodic inputs. Sampling any single frame afterwards
    // needs no history and loops have exactly the same endpoint.
    const warmup=Math.ceil(2/seconds);
    for(let k=-warmup*n;k<n;k++){
      const i=(k%n+n)%n;
      const {turn,y,x,lean}=motion[i],prev=motion[(i+n-1)%n];
      const drop=Math.max(-1,Math.min(1,(prev.y-y)/frame*.61));
      const cross=Math.max(-1,Math.min(1,(prev.x-x+(prev.turn-turn)*.15)/frame));
      const phase=i/n*Math.PI*2;
      const gust=Math.sin(phase*2+side*.64)+.39*Math.sin(phase*3+.4);
      const lift=drive+.13*Math.abs(wind)*drag+.32*Math.max(drop,0)*drag;
      const airflow=(.43*wind+.15*cross+.06*wind*gust)*drag;
      for(let sub=0;sub<steps;sub++){
        for(const [j,part] of chain.entries()){
          const ratio=j/(chain.length-1);
          const rate=stiffness*(1-.34*ratio);
          const parent=chain[j-1];
          const sweep=(.018+lift*.078)*gust;
          // The seam stays clear of the shoulders. The tip can trail and
          // settle under gravity when the actor slows or changes direction.
          const xGoal=parent
            ? parent.x*.74+(.066+lift+drop*.116+sweep-.21*lean)*.26
            : .29+lift*.64-lean*.27;
          const zGoal=parent
            ? parent.z*.66+(spread+airflow+.039*gust)*.34
            : spread+airflow*.36;
          for(const prop of ['x','z']){
            const v='d'+prop,target=prop==='x'?xGoal:zGoal;
            part[v]+=dt*((target-part[prop])*rate*rate-1.67*rate*part[v]);
            part[prop]+=dt*part[v];
          }
          part.x=Math.min(1.39-lean*.5,Math.max(j===0? .155:.014,part.x));
          part.z=Math.min(.84,Math.max(-.84,part.z));
        }
      }
      if(k<0)continue;
      const before=new T.Quaternion();
      for(const part of chain){
        q.setFromEuler(angle.set(part.x,0,part.z,'ZXY'));
        part.values.push(...before.invert().multiply(q).toArray());
        before.copy(q);
      }
    }
    for(const [j,bone] of bones.entries()){
      const {values}=chain[j];
      values.push(...values.slice(0,4));
      bone.quaternion.fromArray(values);
      out.push(new T.QuaternionKeyframeTrack(bone.name+'.quaternion',times,values));
    }
  }
  return out;
}
