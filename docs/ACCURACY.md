# How accurate is it?

Short answer: **the app is careful rather than clever.** It only says it saw a signal when a check on real photos
showed that signal is right about 8 times in 10, and it says "not sure" otherwise. It then reads those signals with
written rules, and it can still be wrong: one photo does not show the tail moving, the minutes before, or the sound.

This page gives the numbers behind that, how they were measured, and what was *not* measured.
Everything below is generated from [accuracy.json](accuracy.json) by `scripts/lab/accuracy-md.mjs`.

## What happens to a photo

1. A vision model (CLIP ViT-B/32, 8-bit) turns the photo into a fingerprint of 512 numbers. The model is a general
   one; it was not trained for dogs and not changed for this app.
2. For each body-language signal a small "head" (512 weights and a threshold) decides from the fingerprint whether
   the signal is visible. The heads are what this project fitted.
3. The signals that are visible, the situation you tap and anything you answer go through written rules
   ([js/data/knowledge.js](../js/data/knowledge.js)) to a reading. That step is not machine learning; you can read it.

## The photos

- **3,583 dog photos** from Wikimedia Commons, taken from behaviour categories such as
  "Yawning dogs" or "Dogs with balls", plus **396 photos without a dog** (cats, people, other animals,
  toys, things, places) for the "is there a dog?" check.
- The label of a photo is the category it was filed under. These are **weak labels**: a photo in "Sleeping dogs" is
  nearly always a sleeping dog, but a yawning dog filed only under its breed counts as "not yawning".
  So the shares below are *lower bounds* for common signals.
- The 9 photos that ship with the app (samples and test photos) were kept out. No head has seen them.

## How each signal was measured

The photos were split into five parts. A head was fitted on four parts and scored the fifth, five times over, so
**every score in the tables comes from a head that had not seen that photo**. A signal's threshold is the lowest
score at which at least 80% of the photos above it carry the label (90% for the tongue, which
otherwise fired too easily). A signal is shipped only if it also catches at least 20% of the labelled
photos and ranks labelled photos above others at least 85% of the time.

## Signals the app can see (18)

"Fires" = photos scoring above the threshold. "Carry the label" = how many of those were filed under the category.
"Catches" = the share of all labelled photos that fire.

| Signal | Labelled photos | Fires on | Carry the label | Catches |
|---|---:|---:|---:|---:|
| Yawning (`yawn`) ¹ | 65 | 32 | 24 (75%) | 37% |
| Tongue out, panting (`tongue_out`) | 339 | 321 | 289 (90%) | 85% |
| Licking lips or nose (`lip_lick`) | 23 | 7 | 6 (86%) | 26% |
| Showing teeth (`teeth`) | 41 | 11 | 9 (82%) | 22% |
| Eyes closed, asleep (`eyes_closed`) | 146 | 148 | 119 (80%) | 82% |
| Looking at the camera (`look_at_you`) | 297 | 133 | 107 (81%) | 36% |
| On its back, belly up (`belly_up`) | 88 | 40 | 32 (80%) | 36% |
| Curled up (`curled`) | 71 | 37 | 30 (81%) | 42% |
| Lying with the chin down (`chin_down`) | 117 | 70 | 56 (80%) | 48% |
| Lying on its side (`side_lying`) ¹ | 99 | 48 | 30 (63%) | 30% |
| Sitting (`sitting`) | 209 | 92 | 74 (80%) | 35% |
| Standing (`standing`) | 185 | 173 | 139 (80%) | 75% |
| Running (`running`) | 173 | 147 | 118 (80%) | 68% |
| Jumping (`jumping`) | 123 | 90 | 72 (80%) | 59% |
| Up on the hind legs (`hind_legs`) ¹ | 245 | 48 | 38 (79%) | 16% |
| Toy or ball (`toy`) | 212 | 160 | 128 (80%) | 60% |
| Eating, at a bowl (`eating`) | 92 | 40 | 32 (80%) | 35% |
| Held or hugged by a person (`held`) | 74 | 45 | 36 (80%) | 49% |

¹ Threshold set after looking at the photos, because the category misses many true cases:

- **Yawning.** Looked at the 32 highest-scoring photos: 24 carry the label; of the 8 that do not, 2 clearly show a yawn, 1 probably does, and 5 show something else (panting, howling, bared teeth, a laughing person). So about 8 in 10 are right.
- **Lying on its side.** Looked at the 48 highest-scoring photos: 30 carry the label; of the 18 that do not, 9 clearly show a dog lying on its side, 8 a dog curled up or lying flat, 1 neither. So about 8 in 10 are right and nearly all are a dog lying down to rest.
- **Up on the hind legs.** Looked at the 48 highest-scoring photos: 38 carry the label and 3 more clearly show a dog up on its hind legs; the rest are drawings or photos too unclear to call. Many of the labelled photos are one series of the same dog, so expect this one to miss more often than the numbers say.

Read the "Catches" column as it is: the app misses most yawns and most lip licks. It is built to stay quiet
rather than guess, and it asks you about what it could not see.

### Looked at by eye

A good number can hide a head that learned the wrong thing (see "Barking" below), so for **every shipped signal**
twelve photos spread evenly over everything it fires on were looked at, and for the borderline ones the 32 to 64
highest-scoring photos. All 18 fire on what their name says. Two notes from that pass:

- **Eyes closed** is really "asleep": it learned from sleeping dogs, so a dog blinking in the sun may not fire.
- **Showing teeth** learned from only 41 photos, many of them working dogs in bite training.
  It fires on a clear snarl; expect it to miss a small lip curl.

These checks were done from contact sheets by the AI assistant that built this project with its author.
They are judgement calls on a few hundred photos, not a second labelled dataset.

## Signals the app does not read from the photo (10)

| Signal | Labelled photos | Why not |
|---|---:|---|
| Barking (`bark`) | 107 | Looked at the photos it scores highest: it had learned "a dog far away in a street", not barking, because most photos in the category come from one series. A still photo rarely shows a bark anyway; the app asks the owner about sound instead. |
| Side-eye (white of the eye showing) (`side_eye`) | 17 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Looking up (`look_up`) | 186 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Head tilted (`head_tilt`) | 33 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Play bow (`play_bow`) | 16 | Ranks labelled photos above others only 74% of the time. |
| Lying upright (sphinx) (`sphinx`) | 55 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| One front paw lifted (`paw_up`) | 20 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Crouching low (`crouch`) | 27 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Stretching (`stretch`) | 17 | Cannot reach 80% precision while still catching 20% of the labelled photos. |
| Wearing clothes (`clothes`) | 95 | Cannot reach 80% precision while still catching 20% of the labelled photos. |

The ears and the tail are missing on purpose: what they mean depends on the breed's own shape and on movement,
which one photo does not show. The app asks you four short questions instead (tail, ears, body, sound).

## "Is there a dog?"

A photo is turned away when the dog check fails or the cat check fires. On the same held-out scores:

- **3,527 of 3,583 dog photos are accepted** (98.4%).
  The rest get the "I can't find a dog" screen, which has a "read it anyway" button.
- **307 of 396 photos without a dog are turned away** (78%):

| Photos of | Turned away |
|---|---:|
| Landscapes and streets | 56 of 56 |
| Cats | 65 of 69 |
| Objects | 24 of 26 |
| People | 83 of 95 |
| Stuffed toys | 19 of 26 |
| Other animals (wolves, foxes, bears, …) | 60 of 124 |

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

Yes, and it is checked. The lab fingerprints photos with the app's own preprocessing code (`js/preprocess.js`), the
app's own model file and the same WebAssembly runtime. `npm run check:browser` then compares a real browser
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
score the heads, and write `js/model/heads.js`, `docs/accuracy.json` and this page.
