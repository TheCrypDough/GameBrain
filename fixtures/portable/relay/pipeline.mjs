import { copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const [action, output] = process.argv.slice(2);
if (action === 'probe') {
  console.log('Portable Relay 1.0');
} else if (action === 'test') {
  const source = await readFile('relay.txt', 'utf8');
  if (source.trim() !== 'Shared relay source') throw new Error('The relay source differs from the fixture.');
  console.log('Relay source passed');
} else if (action === 'build' && output) {
  await copyFile('relay.txt', join(output, 'relay.dat'));
} else throw new Error('Choose probe, test, or build with an output directory.');
