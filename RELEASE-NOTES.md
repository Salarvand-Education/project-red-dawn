# Red Dawn 0.1.1 for Windows

A Windows x64 preview of the solo game. It runs offline after installation and does not include online co-op. Its saves are separate from the web and Android versions.

The installer is unsigned, so Windows SmartScreen may show a warning. Download it from this release and check the hash before running it:

`SHA-256 85e3dbdfe221e39a53d6fbee371f9ed99242539a4d146bb1f6fccadb35fa057d`

The exact installer passed an install-and-launch smoke test on GitHub's native Windows runner: it opened the app and rendered the first playable scene using software WebGL. SmartScreen and physical GPU performance were not tested. `latest.yml` and the `.blockmap` file are for the updater; for a manual install, download the `.exe`.
