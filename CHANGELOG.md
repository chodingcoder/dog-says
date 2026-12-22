# Changelog

All notable changes to this project are written here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-18

First release.

### Added

- Photo → situation → reading: take or choose a dog photo, tap what is going on, and read what the dog is
  probably saying, in the dog's voice, with the reasons underneath.
- On-device reading. A small vision model (CLIP ViT-B/32, 8-bit, 85 MB, plus a 14 MB runtime; downloaded once and kept on the device)
  turns the photo into a fingerprint; small per-signal heads decide which body-language signals are visible.
  The photo never leaves the device and nothing is uploaded.
- A written knowledge base of dog body language: 14 moods, 10 situations, single signals and combinations,
  with the reasoning shown for every reading, what speaks against it, and a second possibility when it is close.
- Four optional questions the photo cannot answer (tail, ears, body tension, sound) that update the reading at once.
- Warnings when the signals call for care (teeth, guarding, fear, heat) and a fixed "this can be wrong" note.
- "No dog in this photo" and "this looks like a cat" screens, with "read it anyway".
- Three sample photos to try the app without a dog nearby.
- Korean and English, installable (PWA), works offline after the first visit.
- Measured accuracy for every signal the app ships, and the list of signals it does not ship and why
  ([docs/ACCURACY.md](docs/ACCURACY.md)).
