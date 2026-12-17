# Chandrabindu for iPhone and iPad

A native SwiftUI client for the Chandrabindu hub (iOS 17+), with the web app's
Sleek look and every feature of the web app.

## Build and install

```bash
scripts/build-ios.sh --test     # unit tests in the iPhone simulator
scripts/build-ios.sh --sim      # run in the iPhone simulator
scripts/build-ios.sh --device   # install on your iPhone
```

`--device` signs with the free personal team in the project. Apps signed that
way stop opening after 7 days; run `--device` again to renew. The iPhone must
be paired with Xcode once; after that it installs over the same Wi-Fi, as long
as the phone is unlocked and Developer Mode is on (Settings, Privacy & Security).
