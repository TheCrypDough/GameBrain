// Isolated module worker. No network model lookup and no camera access.
import {FilesetResolver,PoseLandmarker} from './vision_bundle.mjs';
import {bodyPoints} from '/bloodshot/pose-take.mjs';

let detector;
self.onmessage=async({data})=>{
  const {image,ms}=data;
  try{
    if(!image){
      const vision=await FilesetResolver.forVisionTasks(new URL('.',import.meta.url).href.slice(0,-1),true);
      detector=await PoseLandmarker.createFromOptions(vision,{
        baseOptions:{modelAssetPath:new URL('./pose.task',import.meta.url).href,delegate:'CPU'},
        runningMode:'VIDEO',numPoses:2,outputSegmentationMasks:false
      });
      self.postMessage({ready:true});
      return;
    }
    const result=detector.detectForVideo(image,ms);
    self.postMessage({row:bodyPoints(result,image.width,image.height),multiple:result.landmarks.length>1});
  }catch{
    self.postMessage({error:true});
  }finally{image?.close();}
};
