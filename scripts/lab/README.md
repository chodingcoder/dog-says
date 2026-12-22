# The lab

These are the scripts that produced `js/model/heads.js`, `docs/accuracy.json` and `docs/ACCURACY.md`.
You do **not** need any of this to run or test the app. It is here so the numbers can be checked and the heads
can be fitted again.

Unlike the app, the lab has dependencies. Run everything from this folder:

```sh
cd scripts/lab
npm install
```

## Steps

| Step | Command | What it does |
|---|---|---|
| 1 | `node fetch-commons.mjs` then `node list-more.mjs more.json` and `node dl.mjs` | Lists dog photos in behaviour categories on Wikimedia Commons and downloads 500-pixel copies into `data/` (about 3,600 photos). |
| 2 | `node fetch-neg.mjs` | Downloads about 400 photos without a dog into `neg/`. |
| 3 | `node fingerprint.mjs ../.. data/img ship` and `node fingerprint.mjs ../.. neg/img neg.ship` | Fingerprints every photo with the app's own preprocessing, model file and WebAssembly runtime. |
| 4 | `node train.mjs ship` | Fits one head per signal and the two "is there a dog?" checks, five-fold, and keeps each photo's held-out score. |
| 5 | `node build-heads.mjs ship ../..` | Picks the thresholds, decides what ships (`ship.json` holds the choices made after looking at photos) and writes `js/model/heads.js` and `docs/accuracy.json`. |
| 6 | `node accuracy-md.mjs ../..` | Writes `docs/ACCURACY.md` from those numbers. |

Step 4 downloads CLIP's text half once (about 240 MB, from Hugging Face into `hf-cache/`): each signal starts from
the direction of the sentences that describe it in `signals.lab.json`, and the photos then correct it.

Looking at photos: `node top.mjs ship yawn 48 top-yawn.jpg` makes a contact sheet of the 48 photos a head scores
highest; `ACC=../../docs/accuracy.json node fired.mjs ship fired.jpg yawn toy held` shows twelve photos spread over
everything each head fires on.

Other files: `signals.lab.json` (which categories and which describing sentences belong to each signal),
`holdout.json` (the nine photos that ship with the app and are never used for fitting), `models.mjs` and `probe.mjs`
(the comparison of six models in docs/ACCURACY.md), `split-model.mjs` and `model-info.json` (cutting the model
file into the pieces in `model/`).

## Be gentle with Wikimedia

The download scripts wait between requests and skip a photo when the server says "too many requests";
run them again later to pick up what was skipped. Please keep it that way. The categories change over time, so a
fresh run will not give exactly the same photos or exactly the same numbers.

The photos are not part of this repository: most are under licences that ask for attribution and share-alike,
and the heads do not contain them.
