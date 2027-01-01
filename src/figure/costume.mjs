// Pieces live on existing bones. They are ordinary geometry in the moving
// preview, costume sheet, game and animated GLB. No external textures.
export function costume(T,{suit,cloth,edge,deep,leather,silver,ink,cream,mesh,box,ball,band,form,seam}){
  const solar=suit==='solar',wing=suit==='wing',trail=suit==='trail',pulse=suit==='pulse';
  if(!solar&&!wing&&!trail&&!pulse)return;
  const bronze='#b77c35',brass='#edb85b',carbon='#182131',sand='#d9b77c';
  function plate(parent,name,color,z,path,depth=.012,metal=.18){
    const shape=new T.Shape();
    for(const [i,[x,y]] of path.entries()){
      if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);
    }
    shape.closePath();
    const geo=new T.ExtrudeGeometry(shape,{depth,steps:1,bevelThickness:.0025,bevelSize:.0025,bevelSegments:2});
    return mesh(parent,name,geo,color,0,0,z,metal);
  }
  function lens(parent,name,x,y,z,r,ring,glass){
    ball(parent,name+'Bezel',ring,x,y,z,r,r,.011,.6);
    ball(parent,name+'Inset',ink,x,y,z+.007,r*.81,r*.81,.009);
    ball(parent,name+'Glass',glass,x,y,z+.012,r*.63,r*.63,.012,.24);
    ball(parent,name+'Glint',cream,x-r*.25,y+r*.26,z+.022,r*.15,r*.09,.003);
  }
  function body(torso){
    if(solar){
      form(torso,'Cuirass',deep,[[-.156,.154,.115],[-.105,.178,.132],[-.035,.169,.126],[.078,.21,.155],
        [.13,.215,.157],[.192,.192,.134],[.231,.13,.106],[.257,.109,.094]],1,12);
      band(torso,'Gorget',bronze,.245,.132,.121,.058);
      band(torso,'GoldRim',brass,.265,.135,.125,.014);
      for(let i=0;i<3;i++)band(torso,'Scale',i===0?brass:cloth,-.143+i*.047,.184-i*.003,.139,.042);
      for(const s of [-1,1]){
        plate(torso,'Flame',cloth,.106,[[s*.012,.038],[s*.115,.035],[s*.201,.148],[s*.132,.178],[s*.024,.136]],.034);
        seam(torso,brass,.009,[[0,.022,.16],[s*.077,.059,.16],[s*.157,.13,.144],[s*.195,.172,.098]]);
        seam(torso,brass,.007,[[s*.032,.135,.161],[s*.085,.159,.154],[s*.161,.183,.132]]);
      }
      for(let i=0;i<8;i++){
        const a=Math.PI*i/4;
        box(torso,'SolarRay',brass,.059*Math.sin(a),.096+.059*Math.cos(a),.164,.009,i%2 ? .025 : .041,.009,.55).rotation.z=-a;
      }
      lens(torso,'Sunstone',0,.096,.171,.051,brass,edge);
    }else if(wing){
      band(torso,'Lining',cream,.23,.139,.122,.092);
      band(torso,'FlightRing',edge,.256,.146,.133,.031);
      box(torso,'WingRoot',ink,0,.075,-.16,.245,.248,.105);
      for(const s of [-1,1]){
        seam(torso,leather,.023,[[s*.13,.187,.093],[s*.098,.108,.134],[s*.068,.01,.129],[s*.1,-.145,.101]]);
        seam(torso,edge,.008,[[s*.131,.18,.114],[s*.097,.105,.155],[s*.067,.011,.151]]);
        box(torso,'FlightClasp',silver,.102*s,.105,.158,.055,.035,.008,.58).rotation.z=-s*.26;
        // Three overlapping swept feathers fold behind each shoulder.
        for(let j=0;j<3;j++){
          const w=.389-.056*j,y=.325-.115*j;
          plate(torso,'FlightFin',j===1?deep:cloth,-.187-j*.019,[[s*.067,-.04-j*.033],[s*(w-.038),y-.109],
            [s*w,y],[s*(w-.046),y-.021],[s*.055,.122-.044*j]],.024);
          plate(torso,'WingTip',edge,-.195-j*.019,[[s*(w-.078),y-.126],[s*(w-.038),y-.109],
            [s*w,y],[s*(w-.051),y-.027]],.04);
        }
        mesh(torso,'Jet',new T.CylinderGeometry(.047,.054,.236,16),silver,s*.078,.051,-.218,.55);
        ball(torso,'Intake',deep,s*.078,.17,-.218,.048,.051,.048);
        for(const y of [-.041,.128])
          mesh(torso,'Nozzle',new T.CylinderGeometry(.056,.056,.021,16),edge,s*.078,y,-.218);
        mesh(torso,'Exhaust',new T.CylinderGeometry(.041,.032,.045,16),ink,s*.078,-.083,-.218);
      }
      lens(torso,'Altimeter',0,.026,.14,.046,silver,edge);
    }else if(trail){
      band(torso,'FieldCollar',deep,.229,.123,.115,.072);
      seam(torso,edge,.012,[[0,.238,.123],[0,.166,.148],[0,.074,.148],[0,-.026,.119],[0,-.136,.127]]);
      box(torso,'Haversack',deep,0,.041,-.185,.281,.296,.163);
      box(torso,'PackFlap',cloth,0,.05,-.268,.254,.123,.025);
      const bed=new T.CylinderGeometry(.071,.071,.405,20).rotateZ(Math.PI/2);
      mesh(torso,'Bedroll',bed,sand,0,.204,-.197);
      for(const s of [-1,1]){
        mesh(torso,'BedrollTie',new T.CylinderGeometry(.074,.074,.028,20).rotateZ(Math.PI/2),leather,s*.098,.204,-.197);
        seam(torso,leather,.019,[[s*.129,-.143,.08],[s*.111,.047,.112],[s*.115,.167,.124],[s*.126,.222,.064],[s*.119,.243,0],[s*.116,.224,-.13]]);
        box(torso,'PackStrap',leather,s*.082,.02,-.28,.028,.211,.017);
        box(torso,'FieldPocket',deep,s*.084,-.034,.113,.11,.117,.041).rotation.y=.27*s;
        box(torso,'PocketFlap',cloth,s*.084,-.006,.136,.114,.05,.022).rotation.y=.27*s;
        ball(torso,'Snap',brass,s*.083,-.011,.15,.013,.013,.006,.47);
      }
      lens(torso,'Compass',-.071,.106,.143,.034,brass,edge);
      for(let i=0;i<3;i++)box(torso,'Badge',i===1?edge:cream,.068,.084+i*.023,.15,.048,.012,.007).rotation.z=.17;
    }else{
      band(torso,'Gasket',carbon,.247,.115,.118,.085);
      band(torso,'Halo',edge,.27,.118,.12,.013);
      for(const s of [-1,1]){
        plate(torso,'ChestShell',carbon,.13,[[s*.012,.036],[s*.128,.065],[s*.154,.173],[s*.061,.154],[s*.013,.117]],.026,.42);
        for(let i=0;i<3;i++){
          const x=s*(.05+i*.035),y=.092+i*.016;
          box(torso,'Resonator',edge,x,y,.158,.014,.057,.012,.06).rotation.z=-s*.26;
        }
        seam(torso,edge,.008,[[s*.148,.052,.078],[s*.067,.003,.123],[s*.04,-.036,.121],[s*.114,-.153,.101]]);
        box(torso,'SpineCell',carbon,s*.068,.084,-.151,.11,.259,.084,.36).rotation.z=-s*.105;
        for(let i=0;i<5;i++)box(torso,'Charge',edge,s*(.057+.006*i),.009+i*.043,-.194,.069,.016,.008);
      }
    }
  }
  function arm(s,upper,lower){
    if(solar){
      for(let i=0;i<3;i++){
        const y=-.077+i*.061;
        const layer=form(upper,'GuardPlate',i===1?cloth:deep,[[y-.04,.105,.115],[y-.025,.111,.119],
          [y+.019,.101,.112],[y+.054,.066,.072],[y+.057,.006,.009]],1,12);
        layer.position.x=s*(.015+i*.006);
        band(upper,'PlateRim',brass,y-.025,.113,.123,.015).position.x=layer.position.x;
      }
      form(lower,'Bracer',deep,[[-.213,.068,.073],[-.149,.076,.081],[-.065,.08,.081],[-.041,.065,.071]],1,12);
      band(lower,'BraceRim',brass,-.077,.083,.088,.018);
    }else if(wing){
      ball(upper,'FlightSleeve',deep,0,-.008,0,.096,.099,.099);
      for(let i=0;i<2;i++)band(upper,'Rank',cream,-.102+i*.025,.094,.098,.014);
      band(lower,'Gauntlet',leather,-.18,.069,.074,.089);
    }else if(trail){
      band(upper,'Fold',deep,-.16,.09,.091,.081);
      band(upper,'FoldEdge',sand,-.192,.092,.093,.014);
    }else{
      form(upper,'PulseShell',carbon,[[-.083,.1,.11],[.019,.108,.119],[.078,.083,.092],[.084,.007,.007]],1,8);
      for(let i=0;i<2;i++){
        band(upper,'ShoulderTrace',edge,.012-i*.042,.11,.118,.012);
        band(lower,'WristTrace',edge,-.145-i*.031,.065,.071,.021);
      }
    }
  }
  function leg(shin){
    if(solar){
      form(shin,'Greave',deep,[[-.296,.073,.084],[-.241,.081,.092,-.007],[-.13,.088,.099,-.01],[-.05,.084,.093,-.008]],1,12);
      ball(shin,'KneeGuard',bronze,0,-.02,.061,.077,.094,.045,.41);
      ball(shin,'Enamel',edge,0,-.02,.087,.055,.064,.022);
      band(shin,'BootRim',brass,-.097,.094,.109,.019);
    }else if(wing||pulse){
      band(shin,'Spat',ink,-.184,.083,.093,.125);
      for(let i=0;i<2;i++)band(shin,'ShinStripe',edge,-.158-i*.043,.084,.095,.018);
    }
  }
  return {body,arm,leg};
}
