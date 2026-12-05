import { hasRevisionPackage } from './revision-package.mjs';
import { releasePlatforms } from './release-details.mjs';

export const releaseDownloadSchema = `
  CREATE TABLE release_download (
    release_id TEXT NOT NULL REFERENCES release(id),
    package_release_id TEXT NOT NULL UNIQUE REFERENCES release(id),
    PRIMARY KEY (release_id, package_release_id),
    CHECK (release_id <> package_release_id)
  ) STRICT;
  PRAGMA user_version = 43;
`;

export const releaseTargetSchema = `
  CREATE TABLE release_target (
    release_id TEXT NOT NULL REFERENCES release(id),
    target_release_id TEXT NOT NULL UNIQUE REFERENCES release(id),
    platform TEXT NOT NULL,
    PRIMARY KEY (release_id, target_release_id),
    CHECK (release_id <> target_release_id)
  ) STRICT;
  INSERT INTO release_target
    SELECT d.release_id, d.package_release_id, json_extract(v.build_evidence, '$.platform')
    FROM release_download d JOIN release r ON r.id = d.package_release_id JOIN revision v ON v.id = r.revision_id;
  DROP TABLE release_download;
  PRAGMA user_version = 44;
`;

export const currentRelease = `(l.release_id = r.id OR EXISTS(SELECT 1 FROM release_target t
  WHERE t.release_id = l.release_id AND t.target_release_id = r.id))`;

export function releasePackageTarget(evidence) {
  if (!evidence?.hostedPackage || !hasRevisionPackage(evidence) || !['windows', 'linux', 'macos'].includes(evidence.platform)) return null;
  const platform = evidence.platform;
  const architecture = evidence.architecture ?? evidence.desktopLauncher?.architecture ?? evidence.unityDesktop?.architecture ?? '';
  const label = [releasePlatforms[platform], architecture].filter(Boolean).join(' · ');
  return { platform, architecture, label };
}

export function releaseTarget({ evidence, destination, url }) {
  const pkg = releasePackageTarget(evidence);
  if (pkg) return { ...pkg, kind: 'download' };
  if (destination !== 'store' || !url) return null;
  if (evidence?.kind === 'apple-distribution') {
    const label = evidence.channel === 'testflight' ? 'TestFlight' : 'App Store';
    return { platform: 'ios', channel: evidence.channel, kind: 'store', label, url };
  }
  if (evidence?.kind === 'android-bundle' && evidence.googlePlay) {
    return { platform: 'android', channel: 'production', kind: 'store', label: 'Google Play', url };
  }
  const address = URL.parse(url);
  if (address?.origin === 'https://store.steampowered.com' && /^\/app\/[1-9]\d{0,9}(?:\/|$)/u.test(address.pathname)) {
    return { platform: 'steam', kind: 'store', label: 'Steam', url };
  }
  return null;
}
