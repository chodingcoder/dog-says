// What the app knows about dog body language, as data.
//
// A "signal" is one thing that can be seen (or that the owner taps in): a yawn, a play bow, a tucked tail.
// A "state" is what the dog is most likely saying: "let's play", "I'm uneasy", "stay back".
// A "rule" says: this signal, in these situations, points to these states by this much.
//
// The same signal means different things in different situations, which is why almost every
// signal has more than one rule. A yawn on the sofa is a tired dog; a yawn on the vet's table is not.
//
// Sources for the meanings: AKC "How to Read Dog Body Language", ASPCApro "Canine Body Language",
// Texas A&M VMBS "Understanding Canine Body Language", dvm360 "Canine body language basics",
// Horowitz 2009 (the "guilty look"), Rugaas (calming signals). Summarised in docs/KNOWLEDGE.md.

/** Situations the owner can pick with one tap. `none` = skipped. */
export const CONTEXTS = ['none', 'walk', 'food', 'play', 'greet', 'stranger', 'alone', 'scolded', 'rest', 'vet', 'noise'];

/** What the dog may be saying. Order is only for display and tests. */
export const STATES = [
  'play', 'joy', 'greet', 'content', 'sleepy', 'bored', 'want', 'curious',
  'alert', 'uneasy', 'fear', 'appease', 'warn', 'hot',
];

/** States where the owner should slow down, and the ones that need a safety note. */
export const TENSE = ['uneasy', 'fear', 'appease', 'warn'];

/**
 * Signals. `part` groups them on the result screen. `from` says who can report it:
 * 'photo' = the on-device model looks for it, 'owner' = only the owner can tell (tap).
 * `group` marks owner questions where one answer excludes the others.
 */
export const SIGNALS = {
  // mouth
  yawn: { part: 'mouth', from: 'photo' },
  tongue_out: { part: 'mouth', from: 'photo' },
  lip_lick: { part: 'mouth', from: 'photo' },
  teeth: { part: 'mouth', from: 'photo' },
  bark: { part: 'mouth', from: 'photo' },
  // eyes and head
  side_eye: { part: 'eyes', from: 'photo' },
  eyes_closed: { part: 'eyes', from: 'photo' },
  look_at_you: { part: 'eyes', from: 'photo' },
  look_away: { part: 'eyes', from: 'photo' },
  look_up: { part: 'eyes', from: 'photo' },
  head_tilt: { part: 'head', from: 'photo' },
  // body
  play_bow: { part: 'body', from: 'photo' },
  belly_up: { part: 'body', from: 'photo' },
  curled: { part: 'body', from: 'photo' },
  chin_down: { part: 'body', from: 'photo' },
  sphinx: { part: 'body', from: 'photo' },
  side_lying: { part: 'body', from: 'photo' },
  sitting: { part: 'body', from: 'photo' },
  standing: { part: 'body', from: 'photo' },
  running: { part: 'body', from: 'photo' },
  jumping: { part: 'body', from: 'photo' },
  hind_legs: { part: 'body', from: 'photo' },
  paw_up: { part: 'body', from: 'photo' },
  crouch: { part: 'body', from: 'photo' },
  stretch: { part: 'body', from: 'photo' },
  // around the dog
  toy: { part: 'scene', from: 'photo' },
  eating: { part: 'scene', from: 'photo' },
  held: { part: 'scene', from: 'photo' },
  clothes: { part: 'scene', from: 'photo' },
  // only the owner can tell
  tail_high: { part: 'tail', from: 'owner', group: 'tail' },
  tail_loose: { part: 'tail', from: 'owner', group: 'tail' },
  tail_low: { part: 'tail', from: 'owner', group: 'tail' },
  tail_tucked: { part: 'tail', from: 'owner', group: 'tail' },
  ears_forward: { part: 'ears', from: 'owner', group: 'ears' },
  ears_relaxed: { part: 'ears', from: 'owner', group: 'ears' },
  ears_back: { part: 'ears', from: 'owner', group: 'ears' },
  body_loose: { part: 'body', from: 'owner', group: 'tension' },
  body_stiff: { part: 'body', from: 'owner', group: 'tension' },
  body_shaking: { part: 'body', from: 'owner', group: 'tension' },
  sound_quiet: { part: 'sound', from: 'owner', group: 'sound' },
  sound_whine: { part: 'sound', from: 'owner', group: 'sound' },
  sound_growl: { part: 'sound', from: 'owner', group: 'sound' },
  sound_bark: { part: 'sound', from: 'owner', group: 'sound' },
};

/** The owner questions, in the order they are asked. */
export const OWNER_GROUPS = {
  tail: ['tail_high', 'tail_loose', 'tail_low', 'tail_tucked'],
  ears: ['ears_forward', 'ears_relaxed', 'ears_back'],
  tension: ['body_loose', 'body_stiff', 'body_shaking'],
  sound: ['sound_quiet', 'sound_whine', 'sound_growl', 'sound_bark'],
};

const TENSE_CTX = ['stranger', 'scolded', 'vet', 'noise'];
const EASY_CTX = ['none', 'rest', 'walk', 'food', 'play', 'greet', 'alone'];

/**
 * Rules: [signal, situations, points per state, meaning].
 * situations: '*' = any, an array = only these. Exactly one rule per signal applies in a situation
 * (the first that matches), so the lists below go from specific to general.
 * meaning: key of the sentence that explains this signal in this situation (text.*.js, MEANS).
 */
export const RULES = [
  // ---- mouth
  ['yawn', ['rest', 'none'], { sleepy: 2.0, content: 0.5 }, 'yawn.tired'],
  ['yawn', ['alone'], { sleepy: 1.2, bored: 1.0 }, 'yawn.tired'],
  ['yawn', TENSE_CTX, { uneasy: 2.2 }, 'yawn.stress'],
  ['yawn', '*', { want: 1.0, uneasy: 0.8, joy: 0.3 }, 'yawn.excited'],

  ['tongue_out', ['play', 'walk'], { joy: 1.6, hot: 1.4, play: 0.5 }, 'tongue.active'],
  ['tongue_out', ['vet', 'stranger', 'noise', 'scolded'], { uneasy: 1.5, hot: 0.6 }, 'tongue.stress'],
  ['tongue_out', '*', { content: 1.3, joy: 1.0, hot: 0.5 }, 'tongue.relaxed'],

  ['lip_lick', ['food'], { want: 1.8 }, 'lick.food'],
  ['lip_lick', '*', { uneasy: 1.8, appease: 0.6 }, 'lick.calm'],

  ['teeth', ['play'], { warn: 1.5, play: 0.8 }, 'teeth.play'],
  ['teeth', '*', { warn: 3.0, fear: 0.5 }, 'teeth.warn'],

  ['bark', ['stranger', 'noise'], { alert: 1.8, warn: 0.8, fear: 0.4 }, 'bark.alert'],
  ['bark', ['play'], { play: 1.5, joy: 0.6 }, 'bark.play'],
  ['bark', ['alone'], { uneasy: 1.6, want: 0.8 }, 'bark.alone'],
  ['bark', ['walk', 'food', 'greet'], { want: 1.4, joy: 0.8 }, 'bark.demand'],
  ['bark', '*', { alert: 1.2, want: 0.6 }, 'bark.any'],

  // ---- eyes and head
  ['side_eye', '*', { uneasy: 2.2, fear: 0.6, warn: 0.5 }, 'sideeye'],

  ['eyes_closed', TENSE_CTX, { sleepy: 1.0, uneasy: 0.8 }, 'eyes.squint'],
  ['eyes_closed', '*', { sleepy: 2.2, content: 0.8 }, 'eyes.sleep'],

  ['look_at_you', ['food'], { want: 1.8 }, 'gaze.want'],
  ['look_at_you', ['walk'], { want: 1.5, joy: 0.4 }, 'gaze.want'],
  ['look_at_you', ['play'], { play: 0.9, want: 0.9 }, 'gaze.want'],
  ['look_at_you', ['greet'], { greet: 1.2, joy: 0.3 }, 'gaze.bond'],
  ['look_at_you', ['scolded'], { appease: 0.8, uneasy: 0.5 }, 'gaze.check'],
  ['look_at_you', ['stranger', 'noise', 'vet'], { alert: 0.6, uneasy: 0.5, want: 0.4 }, 'gaze.check'],
  ['look_at_you', '*', { want: 0.7, content: 0.5, curious: 0.4 }, 'gaze.bond'],

  ['look_away', TENSE_CTX, { uneasy: 1.4, appease: 1.2 }, 'away.calm'],
  ['look_away', '*', { alert: 0.6, curious: 0.6, uneasy: 0.3 }, 'away.watch'],

  ['look_up', ['food'], { want: 1.3 }, 'lookup'],
  ['look_up', '*', { want: 0.7, curious: 0.5 }, 'lookup'],

  ['head_tilt', '*', { curious: 2.4 }, 'tilt'],

  // ---- body
  ['play_bow', '*', { play: 3.2 }, 'bow'],

  ['belly_up', TENSE_CTX, { appease: 2.2, fear: 0.6 }, 'belly.appease'],
  ['belly_up', '*', { content: 1.8, play: 0.5, sleepy: 0.5 }, 'belly.trust'],

  ['curled', ['noise', 'vet'], { sleepy: 0.9, uneasy: 0.8 }, 'curled'],
  ['curled', '*', { sleepy: 1.6, content: 0.6 }, 'curled'],

  ['chin_down', ['alone'], { bored: 1.6, uneasy: 0.5 }, 'chin.wait'],
  ['chin_down', ['scolded'], { appease: 1.3, uneasy: 0.7 }, 'chin.sorry'],
  ['chin_down', ['rest', 'none'], { bored: 1.0, content: 0.9, sleepy: 0.8 }, 'chin.rest'],
  ['chin_down', '*', { bored: 0.8, uneasy: 0.5 }, 'chin.wait'],

  ['sphinx', '*', { content: 0.8, alert: 0.5, want: 0.3 }, 'sphinx'],
  ['side_lying', '*', { sleepy: 1.3, content: 1.2 }, 'sidelying'],

  ['sitting', ['food'], { want: 0.9 }, 'sit.wait'],
  ['sitting', '*', { content: 0.3, want: 0.3 }, 'sit'],
  ['standing', '*', { alert: 0.4 }, 'stand'],
  ['running', '*', { joy: 1.6, play: 1.0 }, 'run'],

  ['jumping', ['greet'], { greet: 1.6, joy: 0.6 }, 'jump.greet'],
  ['jumping', ['food'], { want: 1.2, joy: 0.4 }, 'jump.want'],
  ['jumping', '*', { joy: 1.2, play: 1.0 }, 'jump'],

  ['hind_legs', ['greet'], { greet: 1.8, joy: 0.4 }, 'jump.greet'],
  ['hind_legs', ['food'], { want: 1.8 }, 'jump.want'],
  ['hind_legs', '*', { want: 1.0, joy: 0.6 }, 'hind'],

  ['paw_up', ['food', 'play', 'walk', 'greet'], { want: 1.4 }, 'paw.ask'],
  ['paw_up', '*', { want: 0.7, uneasy: 0.5, curious: 0.3 }, 'paw.unsure'],

  ['crouch', ['play'], { play: 0.8, alert: 0.6 }, 'crouch.stalk'],
  ['crouch', '*', { fear: 2.2, uneasy: 0.8 }, 'crouch.fear'],

  ['stretch', ['greet'], { greet: 1.0, content: 0.5 }, 'stretch.greet'],
  ['stretch', '*', { content: 1.0, play: 0.4 }, 'stretch'],

  // ---- around the dog
  ['toy', ['greet'], { greet: 0.9, play: 1.2 }, 'toy.gift'],
  ['toy', '*', { play: 1.8, joy: 0.5 }, 'toy'],
  ['eating', '*', { want: 0.8, content: 0.4 }, 'eating'],
  ['held', '*', { content: 0.3 }, 'held'],
  ['clothes', '*', {}, 'clothes'],

  // ---- only the owner can tell
  ['tail_high', '*', { alert: 0.9, joy: 0.8, want: 0.5 }, 'tail.high'],
  ['tail_loose', '*', { joy: 1.4, greet: 0.8, content: 0.6, play: 0.5 }, 'tail.loose'],
  ['tail_low', '*', { uneasy: 1.2, appease: 0.8, fear: 0.4 }, 'tail.low'],
  ['tail_tucked', '*', { fear: 2.4, appease: 0.8, uneasy: 0.6 }, 'tail.tucked'],

  ['ears_forward', '*', { alert: 1.0, curious: 0.9, want: 0.5, play: 0.3 }, 'ears.forward'],
  ['ears_relaxed', '*', { content: 0.9, joy: 0.3 }, 'ears.relaxed'],
  ['ears_back', ['greet'], { greet: 1.0, appease: 0.6 }, 'ears.back.greet'],
  ['ears_back', '*', { uneasy: 1.2, fear: 0.9, appease: 0.8 }, 'ears.back'],

  ['body_loose', '*', { content: 1.0, joy: 0.6, play: 0.5 }, 'body.loose'],
  ['body_stiff', '*', { warn: 1.3, alert: 1.0, fear: 0.7, uneasy: 0.6 }, 'body.stiff'],
  ['body_shaking', '*', { fear: 2.2, uneasy: 0.8 }, 'body.shaking'],

  ['sound_quiet', '*', {}, 'sound.quiet'],
  ['sound_whine', '*', { uneasy: 1.2, want: 1.0, fear: 0.3 }, 'sound.whine'],
  ['sound_growl', ['play'], { play: 0.9, warn: 0.9 }, 'sound.growl.play'],
  ['sound_growl', '*', { warn: 2.4 }, 'sound.growl'],
  ['sound_bark', ['stranger', 'noise'], { alert: 1.8, warn: 0.8, fear: 0.4 }, 'bark.alert'],
  ['sound_bark', ['play'], { play: 1.5, joy: 0.6 }, 'bark.play'],
  ['sound_bark', ['alone'], { uneasy: 1.6, want: 0.8 }, 'bark.alone'],
  ['sound_bark', ['walk', 'food', 'greet'], { want: 1.4, joy: 0.8 }, 'bark.demand'],
  ['sound_bark', '*', { alert: 1.2, want: 0.6 }, 'bark.any'],
];

/**
 * Pairs that mean more together than apart: [signals that must all be there, situations, points, meaning].
 * These add to the single-signal rules above.
 */
export const COMBOS = [
  // guarding: tense eyes over something the dog has
  [['side_eye', 'toy'], '*', { warn: 2.6, uneasy: 0.4, play: -1.0 }, 'combo.guard'],
  [['side_eye', 'eating'], '*', { warn: 2.8, uneasy: 0.4 }, 'combo.guard'],
  // many dogs put up with a hug rather than enjoy it
  [['held', 'side_eye'], '*', { uneasy: 1.2 }, 'combo.hug'],
  [['held', 'lip_lick'], '*', { uneasy: 1.0 }, 'combo.hug'],
  [['held', 'look_away'], '*', { uneasy: 0.9 }, 'combo.hug'],
  [['held', 'yawn'], '*', { uneasy: 1.0, sleepy: -0.6 }, 'combo.hug'],
  // the whole body says "play"
  [['play_bow', 'tongue_out'], '*', { play: 0.8 }, 'combo.playface'],
  [['play_bow', 'teeth'], '*', { play: 1.2, warn: -2.0 }, 'combo.playface'],
  [['running', 'tongue_out'], '*', { joy: 0.8, hot: 0.5 }, 'combo.zoom'],
  // flat on the floor and panting: cooling down after exercise (or simply too warm)
  [['tongue_out', 'side_lying'], ['walk', 'play', 'none', 'rest'], { hot: 1.9, joy: -0.8 }, 'combo.cooling'],
  [['tongue_out', 'chin_down'], ['walk', 'play', 'none', 'rest'], { hot: 1.9, joy: -0.8, bored: -0.8 }, 'combo.cooling'],
  [['tongue_out', 'sphinx'], ['walk', 'play'], { hot: 1.3, joy: -0.4 }, 'combo.cooling'],
  [['toy', 'look_at_you'], '*', { play: 0.9, want: 0.5 }, 'combo.throw'],
  // real warning: more than one "back off" signal
  [['teeth', 'body_stiff'], '*', { warn: 1.5 }, 'combo.warn'],
  [['teeth', 'sound_growl'], '*', { warn: 1.5, play: -1.0 }, 'combo.warn'],
  [['body_stiff', 'sound_growl'], '*', { warn: 1.2 }, 'combo.warn'],
  [['side_eye', 'body_stiff'], '*', { warn: 1.0, fear: 0.5 }, 'combo.warn'],
  // fear stacks
  [['tail_tucked', 'ears_back'], '*', { fear: 1.2 }, 'combo.fear'],
  [['crouch', 'tail_tucked'], '*', { fear: 1.2 }, 'combo.fear'],
  [['belly_up', 'tail_tucked'], '*', { appease: 1.5, content: -1.5 }, 'combo.appease'],
  [['belly_up', 'body_stiff'], '*', { appease: 1.2, fear: 0.6, content: -1.5 }, 'combo.appease'],
  [['belly_up', 'body_loose'], '*', { content: 1.0, appease: -1.0 }, 'combo.trust'],
  // friendly greeting: ears back with a loose wagging body is not fear
  [['ears_back', 'tail_loose'], '*', { greet: 1.2, joy: 0.6, fear: -1.0, uneasy: -1.0 }, 'combo.softgreet'],
  [['ears_back', 'body_loose'], '*', { greet: 0.8, fear: -0.8, uneasy: -0.8 }, 'combo.softgreet'],
  // tired, for real
  [['yawn', 'eyes_closed'], '*', { sleepy: 1.0, uneasy: -0.8 }, 'combo.sleepy'],
  [['yawn', 'side_lying'], '*', { sleepy: 0.8, uneasy: -0.6 }, 'combo.sleepy'],
  [['yawn', 'curled'], '*', { sleepy: 0.8, uneasy: -0.6 }, 'combo.sleepy'],
  // stress stacks
  [['yawn', 'lip_lick'], '*', { uneasy: 1.0, sleepy: -0.5 }, 'combo.stress'],
  [['lip_lick', 'look_away'], '*', { uneasy: 0.8, appease: 0.6 }, 'combo.stress'],
  [['tongue_out', 'body_stiff'], '*', { uneasy: 1.0, content: -1.0, joy: -0.8 }, 'combo.stress'],
  [['tongue_out', 'body_shaking'], '*', { fear: 0.8, content: -1.2, joy: -1.0 }, 'combo.stress'],
  [['tongue_out', 'body_loose'], '*', { content: 0.6, joy: 0.4 }, 'combo.happyface'],
  [['tongue_out', 'tail_loose'], '*', { joy: 0.8 }, 'combo.happyface'],
  // asking nicely
  [['sitting', 'look_at_you'], ['food', 'walk', 'play'], { want: 0.9 }, 'combo.polite'],
  [['look_at_you', 'sound_whine'], '*', { want: 1.0 }, 'combo.ask'],
  [['paw_up', 'look_at_you'], '*', { want: 0.8 }, 'combo.ask'],
];

/** What the situation alone suggests. Kept small: a situation is a hint, not evidence. */
export const PRIORS = {
  none: { content: 0.2 },
  walk: { joy: 0.6, want: 0.6 },
  food: { want: 0.9 },
  play: { play: 0.9, joy: 0.4 },
  greet: { greet: 1.0, joy: 0.4 },
  stranger: { alert: 0.6, uneasy: 0.4 },
  alone: { bored: 0.5, uneasy: 0.3 },
  scolded: { appease: 0.8, uneasy: 0.5 },
  rest: { content: 0.7, sleepy: 0.4 },
  vet: { uneasy: 0.8, fear: 0.3 },
  noise: { fear: 0.6, uneasy: 0.6, alert: 0.3 },
};

/** How sure the app may sound. See engine.js for how these are used. */
export const CONFIDENCE = {
  high: { evidence: 2.6, margin: 1.2 },
  medium: { evidence: 1.2, margin: 0.45 },
  /** below this much evidence from signals, the answer is "from the situation only" */
  floor: 0.7,
  /** a second state this close to the first is shown as "or maybe" */
  altMargin: 0.9,
};
