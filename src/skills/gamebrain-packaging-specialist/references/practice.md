# Locate an asset outside the archive

A packaged scene opens only while the build directory is mounted. The title appears, but entering the station fails.

1. Hash the archive and extract a copy in an isolated environment with the required runtime and no development folders. Compare contents with the release manifest. Trace the first missing resource when entering the station.
2. Check the asset’s case, relative path, inclusion rule and redistribution status. Rebuild with the smallest approved correction. Repeat from a clean extraction and check that no local config, credentials or private files were added.
