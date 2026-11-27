# Shaberu

An offline Japanese dictionary for iOS, built for learners who mine vocabulary into Anki.

## Dictionaries

**Dictionary**:
A Yomitan-format collection of Entries installed in the app. Every Dictionary, including the Bundled Dictionary, enters the app the same way.
_Avoid_: dict file, database, source

**Bundled Dictionary**:
The JMdict-derived Dictionary that ships preinstalled with the app.
_Avoid_: base dictionary, default dictionary, JMdict (when meaning the installed thing)

**Entry**:
One record in a Dictionary: an Expression, its Reading, and its definitions.
_Avoid_: word, term, result

**Expression**:
The written form of an Entry as it appears in text, often containing kanji.
_Avoid_: headword, spelling, kanji form

**Reading**:
The kana pronunciation of an Expression.
_Avoid_: furigana, kana form

## Searching

**Query**:
The text the user types to search: Japanese (hiragana, katakana, kanji) or English. Romaji is not a supported Query; Latin text is always English.
_Avoid_: search term, input

**Reverse Search**:
Finding Entries whose definitions match an English Query.
_Avoid_: English search, English lookup

**Deinflection**:
Deriving the candidate dictionary forms of a conjugated Query, e.g. 食べなかった → 食べる.
_Avoid_: lemmatization, unconjugation

## Anki

**Note**:
An Anki note the app creates in AnkiMobile from an Entry. The app creates notes, never cards directly.
_Avoid_: card, flashcard

**Sent Note**:
The app's own record that it sent a Note to AnkiMobile. AnkiMobile cannot be queried, so this is the only knowledge the app has of what is in Anki.
_Avoid_: export, synced card

**Mined**:
The state of an Expression + Reading pair for which at least one Sent Note exists, regardless of which Dictionary the Note came from.
_Avoid_: saved, added, in Anki

## Pronunciation

**YouGlish Link**:
A link from an Entry to YouGlish's page of real-speaker video clips for its Expression; the app's only pronunciation aid.
_Avoid_: audio, pronunciation audio
