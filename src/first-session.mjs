import { buildEnvironmentKit, environmentDefaults, environmentInput } from './environment-kit.mjs';
import { stageThreeEnvironment } from './environment-three.mjs';
import { StudioError } from './studio-fields.mjs';
import { chimeReview } from './frames/chime.mjs';
import { courierSource, openOrder, orderCut } from './frames/order.mjs';
import { moonBrief } from './moon/study.mjs';
import { openMoon,openLight } from './moon/tour.mjs';
import { openHour } from './first-hour.mjs';

// Fixed brief identities scoped to the isolated tour database. The same
// buttons resume the demonstrations, including after a host restart.
const examples={
  moon:moonBrief,light:moonBrief,
  tide:{
    requestId:'9db776bf-a302-4e1e-a798-1ded0f555d40',media:'film',title:'The Tide Room',
    description:'Walk through a coastal reading room into the observatory beyond it.',
    brief:'Follow the light to the brass sun. Frame a bench through the left window. Let the player walk the camera route. Ask the crew how to keep both doors clear.'
  },
  tram:{
    requestId:'8d88df11-b157-41e5-8432-f87bfb2bab76',media:'game',title:'The last tram',
    description:'Two actors must hear you and finish their lines to send the tram home.',
    brief:'Set a green signal and ring the bell. Test who can hear and remember you. Interrupt the conductor and see what changes.'
  },
  signal:{
    requestId:'a7e20d45-c462-40c5-b2b7-7ee37b0c9a85',media:'film',title:'The night signal',
    description:'Watch a signal under a door, then make a choice that changes the ending.',
    brief:'Let the audience choose whether to open a door. Make sure the clue survives Skip. Follow each decision all the way to sunrise.'
  },
  street:{
    requestId:'cf3d7d52-852f-4612-a658-716550ec23fc',media:'game',title:'Lantern Lane',
    description:'Bend a seaside market street. Walk it and watch the same place on film.',
    brief:'Find three fallen stars and bring their light to the lighthouse. Let the film show the way. Check the bends before opening the street.'
  },
  harbor:{
    requestId:'b093dbc7-5b56-4da3-ada8-5b4344f97ae4',media:'game',title:'The sunken observatory',
    description:'Explore a small persistent world with two boats.',
    brief:'Make a shared world where two boats raise an observatory together. Check that both see the same tide after they reconnect.'
  },
  rescue:{
    requestId:'ae29e814-c630-45da-b30f-b2a208214e4d',media:'game',title:'Breakwater',
    description:'Recover three crews before the next squall.',
    brief:'Let the player spot a raft, steer into the swell and pull alongside. Keep the nearest crew readable against the waves. Test one change to the route.'
  },
  chime:{
    requestId:'7dc100fc-c481-4ac6-bfbc-837d625be717',media:'film',title:'The last chime',
    description:'A courier lands. A letter box answers with a flash and three glass notes.',
    brief:'Play the cue on the marked frame and another cut. Decide whether the chime should land on the flash or answer it a beat later.'
  },
  cape:{
    requestId:'78e46aaf-8872-453e-a0e8-09cdf8c7532b',media:'film',title:'The pass at dawn',
    description:'A traveller pauses above a valley of watchtowers. The wind lifts a woven cloak.',
    brief:'Pin a signal to the cloth. Follow a fold in the wind and see if the sign stays with the stitches.'
  },
  wick:{
    requestId:'72537d8a-04cd-492f-924b-822b048bc233',media:'film',title:'Special delivery',
    description:'A night courier crosses the city before the lamps go out.',
    brief:'Open with a signal, accelerate across the rooftops and let the letter box answer the same melody. Keep the delivery legible on a phone.'
  }
};

const bookVisits=new Set(['hour','opening','crossing','morning']);
const choices={clip:'signal',order:'wick',titles:'wick'};
const known=name=>bookVisits.has(name)||Object.hasOwn(choices,name)||Object.hasOwn(examples,name);

export function createTour({store,libraryFiles,webBuilds,sheetWorker,recordingEditor,filmPrinter,layoutExporter,scratchRoot,tracking=false}){
  const chime=!!(sheetWorker.canRender&&recordingEditor?.render);
  const moon=!!(filmPrinter?.ready&&typeof filmPrinter.chapter==='function'&&libraryFiles);
  const withPreview=!!(tracking&&sheetWorker.canRender&&libraryFiles);
  const available=name=>known(name)&&(!['cape','titles'].includes(name)||withPreview)&&(name!=='order'||(sheetWorker.canRender&&!!libraryFiles))&&(name!=='chime'||chime)&&(!['moon','light'].includes(name)||moon);
  let active=false;
  async function rescue(projectId,check){
    const label='Three crews · First crossing';
    const original=store.projectDetails(projectId).revisions.findLast(r=>r.label===label&&
      store.revisionWebBuild(projectId,r.id,{optional:true})?.build.rescueRuntime);
    if(original)return original.id;
    const fields=environmentInput({title:'Breakwater storm',timeline:JSON.stringify(environmentDefaults)});
    const saved=await buildEnvironmentKit({profile:fields.profile,scratchRoot,libraryFiles,
      retain:(source,kit,receipt)=>libraryFiles.retainFilePair(source,kit,(profile,bundle)=>{
        check();
        return store.library.saveEnvironment(projectId,fields,profile,bundle,receipt);
      })});
    check();
    const selection=store.library.pinnedEnvironment(projectId,saved.versionId);
    return stageThreeEnvironment({selection,portable:true,atSea:true,libraryFiles,webBuilds,scratchRoot},build=>{
      check();
      const now=store.library.pinnedEnvironment(projectId,saved.versionId);
      if(now.profile.sha256!==selection.profile.sha256||now.kit.sha256!==selection.kit.sha256)
        throw new StudioError('Reopen the original weather timeline before launching.',409);
      return store.addRevision(projectId,{label,destination:'browser',
        notes:'Offline rescue. Steer to a crew and slow down alongside. Test one easier approach on a new revision.'},null,null,build);
    });
  }
  return {
    media:sheetWorker.canRender,chime,moon,cape:withPreview,titles:withPreview,order:available('order'),orderCut,
    blender:!!layoutExporter?.canBlend,
    match(path){
      const name=/^\/studio\/tour\/([a-z]+)$/u.exec(path)?.[1];
      return name&&available(name)?name:null;
    },
    async open(name,check){
      if(!available(name))throw new StudioError('Choose a Studio example.');
      if(active)throw new StudioError('The Studio is preparing another example. Try again when it opens.',409);
      active=true;
      try{
        check();
        if(bookVisits.has(name))return openHour(store,name);
        const {projectId}=store.startIdea({...examples[choices[name]??name],creator:'GameBrain demo crew',action:'rehearse'});
        const path='/studio/projects/'+projectId;
        if(name==='moon'||name==='light'){
          const open=name==='light'?openLight:openMoon;
          return await open({store,p:projectId,libraryFiles,filmPrinter,check});
        }
        if(name==='cape'){
          const source=await sheetWorker.movie(store.library.sheets,projectId,check,'cape');
          return path+'/content/details/new?artwork=1&clip='+source+'&at=18&fps=24';
        }
        if(name==='order'||name==='titles')return await openOrder({store,projectId,sheetWorker,libraryFiles,check,titles:name==='titles'});
        if(name==='chime'){
          const review=await chimeReview({store,projectId,sheetWorker,recordingEditor,libraryFiles,check});
          return path+'/content/frame-notes/'+review;
        }
        if(name==='tide')return path+'/places/design/layout#tide-room';
        if(name==='tram')return path+'/auditions';
        if(name==='clip')return path+'/content/launch-clips';
        if(name==='signal')return path+'/story-lab';
        if(name==='street')return path+'/street';
        if(name==='harbor')return path+'/harbor';
        if(name==='rescue'){
          const id=await rescue(projectId,check);
          check();
          return path+'/revisions/'+id+'/play';
        }
        const sheets=store.library.sheets;
        const source=sheetWorker.canRender?await sheetWorker.movie(sheets,projectId,check):
          await sheetWorker.sample(sheets,projectId,check);
        check();
        const recent=courierSource(sheets.list(projectId),source);
        return path+'/content/frames'+(recent?'/'+recent.id:'?source='+source);
      }finally{active=false}
    }
  };
}
