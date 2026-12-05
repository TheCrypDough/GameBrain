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

export const currentRelease = `(l.release_id = r.id OR EXISTS(SELECT 1 FROM release_download rd
  WHERE rd.release_id = l.release_id AND rd.package_release_id = r.id))`;

export function releasePackageTarget(evidence) {
  if (!evidence?.hostedPackage || !hasRevisionPackage(evidence) || !['windows', 'linux', 'macos'].includes(evidence.platform)) return null;
  const platform = evidence.platform;
  const architecture = evidence.architecture ?? evidence.desktopLauncher?.architecture ?? evidence.unityDesktop?.architecture ?? '';
  const label = [releasePlatforms[platform], architecture].filter(Boolean).join(' · ');
  return { platform, architecture, label };
}
