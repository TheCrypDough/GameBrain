import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { StudioError } from './studio-fields.mjs';

// Callers select and verify each exact source before opening a download.
// Keep at most one file open. Cancellation must release that file as well.
export async function streamLibraryZip(response,libraryFiles,{filename,documents,files,timestamp,recheck}) {
  const { ZipFile }=await import('yazl').catch(()=>{
    throw new StudioError('Install the GameBrain checkout dependencies to export a ZIP.',409);
  });
  recheck?.();
  const archive=new ZipFile();
  archive.on('error',error=>archive.outputStream.destroy(error));
  const active=new Set();
  const mtime=new Date(timestamp);
  for(const [name,content] of Object.entries(documents))archive.addBuffer(Buffer.from(content),name,{mtime});
  for(const {path,version} of files){
    archive.addReadStreamLazy(path,{mtime,size:version.size,compress:false},callback=>{
      if(archive.outputStream.destroyed)return callback(new Error('Download closed.'));
      const stream=Readable.from(libraryFiles.archiveChunks(version),{objectMode:false});
      active.add(stream);
      stream.once('error',error=>archive.outputStream.destroy(error));
      stream.once('close',()=>active.delete(stream));
      callback(null,stream);
    });
  }
  response.setHeader('Content-Type','application/zip');
  response.setHeader('Content-Disposition',`attachment; filename="${filename}"`);
  const output=pipeline(archive.outputStream,response);
  try {
    archive.end();
    await output;
  } finally {
    for(const stream of active)stream.destroy();
  }
}
