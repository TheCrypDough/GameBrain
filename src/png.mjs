import { crc32, deflateSync } from 'node:zlib';

function chunk(name, bytes) {
  const data = Buffer.alloc(12 + bytes.length);
  data.writeUInt32BE(bytes.length);
  data.write(name, 4, 'ascii');
  bytes.copy(data, 8);
  data.writeUInt32BE(crc32(data.subarray(4, -4)), data.length - 4);
  return data;
}

// One filter byte followed by the channel bytes on each scanline.
export function encodePng(width, height, pixels, channels = 3) {
  if (![3, 4].includes(channels) || pixels.length !== (width * channels + 1) * height) {
    throw new Error('Invalid raster dimensions.');
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}
