# Bundled Dictionary is downloaded on first launch

The app is offline-first, yet the Bundled Dictionary is not shipped inside the app binary: CI runs the same TypeScript importer used on-device to build a ready-made SQLite database and publishes it as a release asset, which the app downloads once on first launch. Shipping it in the binary was rejected because the source data unpacks to ~500 MB, bloating the App Store download; importing the raw zip on-device was rejected as too slow. A side benefit is that the Bundled Dictionary can update without an app release.
