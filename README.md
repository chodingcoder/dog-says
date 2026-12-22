<h1 align="center">🐶 Dog Says</h1>

<p align="center">
  <b>Take a photo of your dog, tap what is going on, and read what your dog is probably trying to say,<br>with the reasons. It runs on the phone itself: the photo never leaves the device.</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/photos%20uploaded-none-4e9a06" alt="no photo is uploaded">
  <img src="https://img.shields.io/badge/works-offline-f5a03c" alt="works offline">
  <img src="https://img.shields.io/badge/app%20dependencies-0-success" alt="zero dependencies">
  <img src="https://img.shields.io/badge/languages-한국어%20%7C%20English-blue" alt="Korean and English">
  <img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT">
</p>

<p align="center"><a href="README.ko.md">한국어</a></p>

<p align="center">
  <img src="docs/hero.png" alt="Three phone screens: the first screen with Take a photo and Choose a photo, a yawning dog with the question What is going on right now, and the reading I yawned, but I'm not sleepy. I'm nervous, with what was seen in the photo underneath" width="820">
</p>

<p align="center"><b>Try it:</b> <a href="https://chodingcoder.github.io/dog-says/">chodingcoder.github.io/dog-says</a></p>

## Quick start

| | |
|---|---|
| **Use it now** | Open https://chodingcoder.github.io/dog-says/ on your phone. No install, no sign-up. The first visit downloads the reading tool (about 100 MB, once: an 85 MB vision model and the 14 MB runtime that runs it; Wi-Fi is a good idea). No dog nearby? Three sample photos are on the first screen. |
| **Put it on your phone** | Open that link, then **Chrome → Install app** (Android) or **Share → Add to Home Screen** (iPhone). It opens offline afterwards. |
| **Run it yourself** | `git clone https://github.com/chodingcoder/dog-says.git && cd dog-says && npm start` → http://localhost:4180/. No build step, no dependencies, Node 22+. |
| **Check it works** | `npm test` — 77 tests. `npm run check:browser` runs the real app in a hidden Chrome or Edge — 24 checks. |

## What you get

The same yawn, two situations. This is what the app says for the sample photo above:

| You tap | The dog says | Mood | Why |
|---|---|---|---|
| **Vet, groomer or bath** | "I yawned, but I'm not sleepy. I'm nervous." | Uneasy or tense | A yawn in a tense moment is often not tiredness. Dogs yawn to calm themselves down. |
| **Resting** | "Yaaawn. I'm so sleepy." | Sleepy | A yawn while resting usually means just what it looks like: a tired dog. |

Every reading comes with:

- **What it saw** in the photo, signal by signal, and what each one usually means.
- **What speaks against it**, and a second possibility when two readings are close.
- **How sure it is**, in words: *fairly sure*, *probably*, *not sure*.
- **What you can do now**, two short tips for this mood in this situation.
- **A warning when it matters**: warning signals, guarding food or a toy, fear, heat, a hug the dog only puts up with. And always the line *"This can be wrong. It is a guess from a single photo."*

## How it works

1. **Take or choose a photo.** Face and body in the frame work best.
2. **Tap the situation.** Walk time, food or treats, playing, you just came home, a new person or dog, left alone, just told off, resting, the vet or groomer, a loud noise or new place. Or skip it.
3. **Read.** If the photo did not show enough, the app says so and asks you four short questions instead
   (tail, ears, body, sound). Each answer updates the reading at once.

Under the hood there are two separate parts, and only the first is machine learning:

| Part | What it does | Where to look |
|---|---|---|
| **Seeing** | A small vision model turns the photo into 512 numbers. One small "head" per signal decides whether that signal is visible: yawning, tongue out, licking lips, teeth, eyes closed, looking at you, belly up, curled up, chin down, lying on the side, sitting, standing, running, jumping, up on the hind legs, a toy, eating, being held. **18 signals**, each one shipped only after it was right about 8 times in 10 on photos it had not seen. | [docs/ACCURACY.md](docs/ACCURACY.md) |
| **Reading** | Written rules of dog body language: 83 single-signal rules and 36 combinations over 14 moods and 10 situations. No model here; you can read every rule and every sentence the app can say. | [js/data/knowledge.js](js/data/knowledge.js), [js/data/text.en.js](js/data/text.en.js) |

## The photo stays on your phone

- There is no server. The app is a folder of static files; the vision model runs in your browser (WebAssembly).
- The page forbids itself from talking to any other website (a content security policy with `connect-src 'self'`),
  and the code has no upload, no analytics, no cookies. The one thing it keeps between visits is your language choice.
- This is tested, not just promised: `test/privacy.test.js` checks the code, and `npm run check:browser` watches every
  request a real browser makes while photos are read — the page's and its worker's — and fails if one goes anywhere
  but the app's own address. It also stops the server and checks that the app still opens and reads a photo.

## How accurate is it?

Careful rather than clever. It stays quiet unless it is fairly sure, so it misses a lot:

| Signal | When it says so, it is right about | It catches about |
|---|---:|---:|
| Tongue out, panting | 9 in 10 | 85% of them |
| Eyes closed, asleep | 8 in 10 | 82% |
| Standing · running · jumping | 8 in 10 | 59–75% |
| A toy or ball | 8 in 10 | 60% |
| Curled up · chin down · held by a person | 8 in 10 | 42–49% |
| Yawning | 8 in 10 | 37% |
| Looking at you · sitting · belly up · eating | 8 in 10 | 35–36% |
| Lying on its side · licking lips · showing teeth · up on the hind legs | 8 in 10 | 16–30% |

Measured on about 3,600 dog photos from Wikimedia Commons, each scored by a head that had never seen it.
What it **cannot** see in a photo yet: a play bow, a head tilt, side-eye, a lifted paw, barking, and anything about
the tail or the ears. That is what the four questions are for.

And the honest limits: the signal detection is measured, the step from signals to "your dog is uneasy" is not —
it follows published descriptions of dog body language, and no behaviourist has scored the readings. It has been
run in Chrome on a Windows PC, not yet on real phones. Everything, including what went wrong along the way
(a "barking" detector that had really learned "a dog far away in a street"), is in
[docs/ACCURACY.md](docs/ACCURACY.md).

**It is a way to look more closely at your dog, not a diagnosis.** If your dog seems to be in pain, or shows its
teeth, ask a vet or a qualified trainer.

## Development

```sh
npm start                 # http://localhost:4180/
npm test                  # 77 tests, no dependencies, no browser needed
npm run check:browser     # the real app in a hidden Chrome or Edge: 24 checks
```

| Folder | What is in it |
|---|---|
| `index.html`, `css/`, `js/` | The app. Plain HTML, CSS and JavaScript modules; nothing to build. |
| `js/data/` | The knowledge base and every sentence, in Korean and English. |
| `js/model/heads.js` | The 18 signal heads and their thresholds (generated). |
| `model/`, `vendor/ort/` | The vision model, cut into five pieces of at most 20 MB, and the ONNX Runtime Web files that run it. |
| `samples/`, `test/fixtures/` | Public-domain dog photos for trying and testing. None was used to fit the heads. |
| `scripts/lab/` | How the photos were collected and the heads fitted and measured. Not needed to run the app. |

Useful addresses while working on it: `?lang=en` or `?lang=ko`, `?sample=yawn&context=vet` (opens straight at a
reading), `?debug` (puts the app's state on `window.dogSays`), `?nosw` (no offline copy).

A new language is two files: copy `js/data/text.en.js` and the `en` block in `js/i18n.js`.
Corrections to the body-language rules are very welcome, especially from trainers and vets: every rule in
`js/data/knowledge.js` is one line.

## Credits

The vision model is CLIP ViT-B/32 by OpenAI in an 8-bit ONNX build by Xenova; it runs on ONNX Runtime Web by
Microsoft. The sample and test photos are public-domain and CC0 photos from Wikimedia Commons.
Details and licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE)
