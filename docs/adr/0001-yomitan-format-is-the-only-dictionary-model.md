# Yomitan format is the only dictionary model

The app must eventually import arbitrary Yomitan dictionaries, so JMdict is not given its own parser or schema: it ships as a preinstalled Yomitan-format dictionary and flows through the same import pipeline and storage as any user-imported one. This gives one data model and one search path and exercises the importer from day one, at the cost of losing JMdict-specific structure (kanji/kana restrictions, POS codes) that Yomitan flattens into tags and structured content.
