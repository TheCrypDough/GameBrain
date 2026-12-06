export const maxInspectionImageBytes = 4 * 1024 * 1024;

export const rasterImageTypes = new Map([
  ['image/png', bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && bytes.toString('ascii', 12, 16) === 'IHDR'],
  ['image/jpeg', bytes => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255],
  ['image/webp', bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP']
]);
