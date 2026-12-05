import { choice, required } from './studio-fields.mjs';

export const releaseGenres = {
  action: 'Action', adventure: 'Adventure', comedy: 'Comedy', documentary: 'Documentary', drama: 'Drama',
  fantasy: 'Fantasy', horror: 'Horror', mmo: 'MMO', platformer: 'Platformer', puzzle: 'Puzzle',
  racing: 'Racing', roleplaying: 'Role-playing', 'science-fiction': 'Science fiction', shooter: 'Shooter',
  simulation: 'Simulation', sports: 'Sports', stealth: 'Stealth', strategy: 'Strategy', thriller: 'Thriller', other: 'Other'
};

export const releasePlatforms = {
  web: 'Web', windows: 'Windows', linux: 'Linux', macos: 'macOS', ios: 'iOS', android: 'Android',
  steam: 'Steam', playstation: 'PlayStation', xbox: 'Xbox', switch: 'Nintendo Switch', other: 'Other'
};

export const releaseDetailFields = {
  instructions: 'Controls or viewing instructions',
  accessibility: 'Accessibility',
  aiUse: 'AI use',
  credits: 'Credits and usage rights'
};
export const releaseDetailLimit = 1500;

export const releaseDetailsSchema = `
  ALTER TABLE revision ADD COLUMN release_details TEXT CHECK (json_valid(release_details) OR release_details IS NULL);
  PRAGMA user_version = 40;
`;

export function parseReleaseDetails(input) {
  const details = {};
  if (input.genre) details.genre = choice(input.genre, releaseGenres, 'genre');
  const platforms = Object.keys(releasePlatforms).filter(platform => input[`platform-${platform}`] === 'yes');
  if (platforms.length) details.platforms = platforms;
  for (const [key, label] of Object.entries(releaseDetailFields)) {
    if (typeof input[key] === 'string' && input[key].trim()) details[key] = required(input[key], label, releaseDetailLimit);
  }
  return Object.keys(details).length ? JSON.stringify(details) : null;
}

export function withReleaseDetails({ release_details, ...row }) {
  return { ...row, releaseDetails: JSON.parse(release_details) };
}
