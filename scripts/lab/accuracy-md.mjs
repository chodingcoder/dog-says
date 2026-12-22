// Writes docs/ACCURACY.md from docs/accuracy.json (made by build-heads.mjs), so the numbers in the document
// are always the numbers behind the shipped heads.
// usage: node accuracy-md.mjs <project folder>
import fs from 'node:fs';
import path from 'node:path';

const project = process.argv[2];
const a = JSON.parse(fs.readFileSync(path.join(project, 'docs/accuracy.json'), 'utf8'));
const NAMES = {
  yawn: 'Yawning', tongue_out: 'Tongue out, panting', lip_lick: 'Licking lips or nose', teeth: 'Showing teeth', bark: 'Barking',
  side_eye: 'Side-eye (white of the eye showing)', eyes_closed: 'Eyes closed, asleep', look_at_you: 'Looking at the camera', look_up: 'Looking up',
  look_away: 'Looking away', head_tilt: 'Head tilted', play_bow: 'Play bow', belly_up: 'On its back, belly up', curled: 'Curled up',
  chin_down: 'Lying with the chin down', sphinx: 'Lying upright (sphinx)', side_lying: 'Lying on its side', sitting: 'Sitting', standing: 'Standing',
  running: 'Running', jumping: 'Jumping', hind_legs: 'Up on the hind legs', paw_up: 'One front paw lifted', crouch: 'Crouching low',
  stretch: 'Stretching', toy: 'Toy or ball', eating: 'Eating, at a bowl', held: 'Held or hugged by a person', clothes: 'Wearing clothes',
};
const pct = (x) => `${Math.round(x * 100)}%`;
const name = (id) => `${NAMES[id] || id} (\`${id}\`)`;
const shipped = Object.entries(a.shipped);
const reviewed = shipped.filter(([, s]) => s.reviewed);
const g = a.gates.together;
const GROUPS = { scene: 'Landscapes and streets', thing: 'Objects', person: 'People', cat: 'Cats', toy: 'Stuffed toys', animal: 'Other animals (wolves, foxes, bears, …)' };

const md = `# How accurate is it?

Short answer: **the app is careful rather than clever.** It only says it saw a signal when a check on real photos
showed that signal is right about 8 times in 10, and it says "not sure" otherwise. It then reads those signals with
written rules, and it can still be wrong: one photo does not show the tail moving, the minutes before, or the sound.

This page gives the numbers behind that, how they were measured, and what was *not* measured.
Everything below is generated from [accuracy.json](accuracy.json) by \`scripts/lab/accuracy-md.mjs\`.

## What happens to a photo

1. A vision model (CLIP ViT-B/32, 8-bit) turns the photo into a fingerprint of 512 numbers. The model is a general
   one; it was not trained for dogs and not changed for this app.
2. For each body-language signal a small "head" (512 weights and a threshold) decides from the fingerprint whether
   the signal is visible. The heads are what this project fitted.
3. The signals that are visible, the situation you tap and anything you answer go through written rules
   ([js/data/knowledge.js](../js/data/knowledge.js)) to a reading. That step is not machine learning; you can read it.

## The photos

- **${a.photos.toLocaleString('en')} dog photos** from Wikimedia Commons, taken from behaviour categories such as
  "Yawning dogs" or "Dogs with balls", plus **${a.nonDogPhotos} photos without a dog** (cats, people, other animals,
  toys, things, places) for the "is there a dog?" check.
- The label of a photo is the category it was filed under. These are **weak labels**: a photo in "Sleeping dogs" is
  nearly always a sleeping dog, but a yawning dog filed only under its breed counts as "not yawning".
  So the shares below are *lower bounds* for common signals.
- The ${a.heldOut} photos that ship with the app (samples and test photos) were kept out. No head has seen them.

## How each signal was measured

The photos were split into five parts. A head was fitted on four parts and scored the fifth, five times over, so
**every score in the tables comes from a head that had not seen that photo**. A signal's threshold is the lowest
score at which at least ${pct(a.rules.minPrecision)} of the photos above it carry the label (${pct(0.9)} for the tongue, which
otherwise fired too easily). A signal is shipped only if it also catches at least ${pct(a.rules.minRecall)} of the labelled
photos and ranks labelled photos above others at least ${pct(a.rules.minAuc)} of the time.

## Signals the app can see (${shipped.length})

"Fires" = photos scoring above the threshold. "Carry the label" = how many of those were filed under the category.
"Catches" = the share of all labelled photos that fire.

| Signal | Labelled photos | Fires on | Carry the label | Catches |
|---|---:|---:|---:|---:|
${shipped.map(([id, s]) => `| ${name(id)}${s.reviewed ? ' ¹' : ''} | ${s.positives} | ${s.fired} | ${s.hits} (${pct(s.precision)}) | ${pct(s.recall)} |`).join('\n')}

¹ Threshold set after looking at the photos, because the category misses many true cases:

${reviewed.map(([id, s]) => `- **${NAMES[id]}.** ${s.reviewed}`).join('\n')}

Read the "Catches" column as it is: the app misses most yawns and most lip licks. It is built to stay quiet
rather than guess, and it asks you about what it could not see.

### Looked at by eye

A good number can hide a head that learned the wrong thing (see "Barking" below), so for **every shipped signal**
twelve photos spread evenly over everything it fires on were looked at, and for the borderline ones the 32 to 64
highest-scoring photos. All ${shipped.length} fire on what their name says. Two notes from that pass:

- **Eyes closed** is really "asleep": it learned from sleeping dogs, so a dog blinking in the sun may not fire.
- **Showing teeth** learned from only ${a.shipped.teeth ? a.shipped.teeth.positives : 'a few'} photos, many of them working dogs in bite training.
  It fires on a clear snarl; expect it to miss a small lip curl.

These checks were done from contact sheets by the AI assistant that built this project with its author.
They are judgement calls on a few hundred photos, not a second labelled dataset.

## Signals the app does not read from the photo (${Object.keys(a.notShipped).length})

| Signal | Labelled photos | Why not |
|---|---:|---|
${Object.entries(a.notShipped).map(([id, s]) => `| ${name(id)} | ${s.positives} | ${s.reason[0].toUpperCase() + s.reason.slice(1)}${/[.!?]$/.test(s.reason) ? '' : '.'} |`).join('\n')}

The ears and the tail are missing on purpose: what they mean depends on the breed's own shape and on movement,
which one photo does not show. The app asks you four short questions instead (tail, ears, body, sound).

## "Is there a dog?"

A photo is turned away when the dog check fails or the cat check fires. On the same held-out scores:

- **${g.dogPhotosAccepted.toLocaleString('en')} of ${g.dogPhotos.toLocaleString('en')} dog photos are accepted** (${(g.dogPhotosAccepted / g.dogPhotos * 100).toFixed(1)}%).
  The rest get the "I can't find a dog" screen, which has a "read it anyway" button.
- **${g.otherPhotosTurnedAway} of ${g.otherPhotos} photos without a dog are turned away** (${pct(g.otherPhotosTurnedAway / g.otherPhotos)}):

| Photos of | Turned away |
|---|---:|
${Object.entries(g.byGroup).sort((x, y) => y[1].turnedAway / y[1].photos - x[1].turnedAway / x[1].photos).map(([k, v]) => `| ${GROUPS[k] || k} | ${v.turnedAway} of ${v.photos} |`).join('\n')}

Wolves and foxes look like dogs to it, and so do some stuffed toys. The app will happily read a wolf.

## Why this model

Six candidates were compared on the same 1,929 photos (average over 27 signals of how often a head ranks a
labelled photo above an unlabelled one; higher is better):

| Model | File measured | Score |
|---|---:|---:|
| CLIP ViT-B/32, full precision (image half) | 335 MB | 0.924 |
| **CLIP ViT-B/32, 8-bit (image half) — shipped** | **85 MB** | **0.922** |
| TinyCLIP ViT-61M/32, full precision (image and text in one file) | 441 MB | 0.900 |
| TinyCLIP ViT-40M/32, full precision (image and text in one file) | 322 MB | 0.897 |
| TinyCLIP ViT-40M/32, 8-bit (image and text in one file) | 82 MB | 0.889 |
| TinyCLIP ViT-8M/16, full precision (image and text in one file) | 90 MB | 0.862 |

The 8-bit CLIP costs almost nothing against full precision. The TinyCLIP models would be a lighter download once
cut down to their image half and made 8-bit, but even at full precision they were worse exactly where it matters
(the smallest one: yawns 0.84, lip licks 0.77, teeth 0.78). So the app pays 85 MB once; it stays on the device afterwards.

## Does the browser see what the lab saw?

Yes, and it is checked. The lab fingerprints photos with the app's own preprocessing code (\`js/preprocess.js\`), the
app's own model file and the same WebAssembly runtime. \`npm run check:browser\` then compares a real browser
against the lab on the nine test photos: eight agree to the fifth decimal (cosine 1.0000) and one, a photo with an
embedded colour profile that the browser applies, agrees to 0.995. An earlier version fingerprinted in the lab with
a different runtime and resizer and only reached 0.96; the heads were refitted after that was fixed.

## What was not measured

- **Phone photos of your dog.** Wikimedia photos are tidier than a quick snap in a dark hallway. Expect more
  "not sure" answers, not more confident wrong ones — but that expectation itself is untested.
- **Whether the reading is right.** The signal detection is measured. The step from signals to "your dog is uneasy"
  follows published descriptions of dog body language, written down as rules; no behaviourist has scored the
  readings, and no study backs the app as a whole.
- **Breeds and coats.** Not broken down. Flat faces, cropped ears, docked tails and very dark or very fluffy dogs
  hide signals from people too.
- **Real phones.** The app was run in Chrome on a Windows PC (about a quarter of a second per photo). It was not
  run on an iPhone or an Android phone, and reading time there is unknown.

It is a way to look more closely at your dog, not a diagnosis. If your dog seems to be in pain, or shows its teeth,
ask a vet or a qualified trainer.

## Measure it again

The scripts are in [scripts/lab/](../scripts/lab/): they list and download the photos, fingerprint them, fit and
score the heads, and write \`js/model/heads.js\`, \`docs/accuracy.json\` and this page.
`;
fs.writeFileSync(path.join(project, 'docs/ACCURACY.md'), md);
console.log('wrote docs/ACCURACY.md', md.length, 'chars');
