// Kept free of project data. Both the team directory and the in-scene
// picker use these same word boundaries, including on a phone.
export const normalized = value => ' ' + value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim() + ' ';

export function roleSearch(value) {
  const match=indexedSearch(value);
  return fields=>match(normalized(fields));
}

export function indexedSearch(value) {
  const terms=normalized(value).trim().split(/\s+/u).filter(Boolean);
  return text=>terms.every(part=>text.includes(' '+part));
}
