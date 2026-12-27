// Tour and creator prints use the same store, renderer, idempotency
// stamp and Library snapshot. The caller supplies the session check.
export async function printRehearsal({store,p,id,job,filmPrinter,libraryFiles,current,confirm=current}){
  const {chapterReels:reels,motion}=store;
  const key='reel-'+id;
  let film=reels.find(p,id,job.stamp);
  if(film){
    await libraryFiles.verify({id:film.versionId,sha256:film.sha256,size:film.size});
    current();
  }else{
    [film]=await filmPrinter.chapter({p,key,job,studio:motion,libraryFiles,check:current,save:(file,report)=>{
      current();
      return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
        confirm();
        return [reels.save(p,id,job,snapshot,report)];
      });
    }});
  }
  return film;
}
