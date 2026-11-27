# Pronunciation via YouGlish link, not in-app audio

The app plays no audio. Instead, an Entry links out to `https://youglish.com/pronounce/{Expression}/japanese` (opened in an in-app Safari view), and Notes can carry the same link via a `{youglish-url}` placeholder. In-app audio was rejected: the best-coverage source (JapanesePod101) is unlicensed hotlinking, licensed sources (Wikimedia Commons) cover only a few thousand words, and offline audio collections can't be attached to AnkiMobile Notes because AnkiMobile only ingests media by downloading a URL. Real-speaker clips in context were judged more useful than fragile word audio.

## Considered Options

- Yomitan-style user-configured online audio sources (custom URL / JSON), cached locally
- Importable offline Audio Packs (local-audio-yomichan collections): playback only, not attachable to Notes
- iOS on-device TTS: full coverage but unreliable pitch accent, and not attachable to Notes
