// Only accept the exact CLI replies checked against Studio's project,
// camera, tracking and motion formats. Never infer compatibility from a prefix.
export const currentRelease='0.1.2';
export const releases=Object.freeze(['0.1.1',currentRelease]);
export const bloodshotRelease=reply=>releases.find(version=>reply==='bloodshot '+version);
export const performanceTools=Object.freeze(releases.map(version=>'Bloodshot '+version+' · Performance'));
