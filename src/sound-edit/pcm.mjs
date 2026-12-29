import {StudioError} from '../studio-fields.mjs';
import {hz,maxTime} from './mix.mjs';

export const maxBytes=44+4*hz*maxTime;

// Accept only the exact, interleaved stereo PCM produced by the editor.
// No embedded metadata, file paths or instructions for another decoder.
export function inspectMix(bytes){
  const size=bytes.length-44;
  if(size<4||size%4||size>maxBytes-44||bytes.toString('latin1',0,4)!=='RIFF'||
      bytes.readUInt32LE(4)!==size+36||bytes.toString('latin1',8,16)!=='WAVEfmt '||
      bytes.readUInt32LE(16)!==16||bytes.readUInt16LE(20)!==1||bytes.readUInt16LE(22)!==2||
      bytes.readUInt32LE(24)!==hz||bytes.readUInt32LE(28)!==hz*4||bytes.readUInt16LE(32)!==4||
      bytes.readUInt16LE(34)!==16||bytes.toString('latin1',36,40)!=='data'||bytes.readUInt32LE(40)!==size)
    throw new StudioError('Save the stereo WAV from Sound edit.');
  return size/(hz*4);
}
