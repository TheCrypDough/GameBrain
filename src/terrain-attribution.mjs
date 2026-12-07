export const terrainCreditsFile = 'terrain-credits.txt';

export function terrainNotices(sources) {
  const notices = new Set(sources.filter(source => source.geocells || source.subsets).map(({ credit, rights }) => `${credit}\n\n${rights}`));
  return notices.size ? Buffer.from([...notices].join('\n\n') + '\n') : null;
}
