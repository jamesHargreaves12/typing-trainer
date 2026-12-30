
// Gamma sampler (Marsaglia & Tsang)
function gammaSample(shape, scale = 1) {
  if (shape < 1) {
    // Weibull algorithm for shape < 1
    const u = Math.random();
    return gammaSample(1 + shape, scale) * Math.pow(u, 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    let x, v;
    do {
      x = normalSample(); // N(0,1)
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (
      u < 1 - 0.0331 * (x * x) * (x * x) ||
      Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))
    ) {
      return scale * d * v;
    }
  }
}

// Normal sampler using Box–Muller
function normalSample() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random(); // avoid 0
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Beta sampler
function betaSample(alpha, beta) {
  const x = gammaSample(alpha, 1);
  const y = gammaSample(beta, 1);
  return x / (x + y);
}

function pickBandits(availableBandits, count = 2, deduplicate_column = null) {
  for (let i = 0; i < availableBandits.length; i++) {
    const bandit = availableBandits[i];
    const p = betaSample(bandit.alpha, bandit.beta);
    bandit.weight = p;
  }

  retBandits = [];
  retBanditsKeys = [];
  sortedBandits = availableBandits.sort((a, b) => b.weight - a.weight);
  for (let i = 0; i < sortedBandits.length; i++) {
    const bandit = sortedBandits[i];
    const key = bandit[deduplicate_column];
    if (deduplicate_column) {
      if (retBanditsKeys.includes(key)) {
        continue;
      }
      retBanditsKeys.push(key);
    }
    retBandits.push(bandit);
    if (retBandits.length >= count) {
      break;
    }
  }
  return retBandits.slice(0, count);
}

function getPassageVariants(firstRep, count = 2) {
  if (count != 2) {
    throw new Error("count must be 2");
  }
  const seenGroups = [firstRep.group];
  const passageAndGroup = [];
  const INITIAL_SENTENCE_VARIANTS = HYPERPARAMS.INITIAL_SEQUENCES;
  const INITIAL_SENTENCE_VARIANTS_CONDITIONAL = HYPERPARAMS.INITIAL_SEQUENCES_CONDITIONAL;
  for (let i = 0; i < INITIAL_SENTENCE_VARIANTS.length; i++) { // Ignore the first group since we will always show this for now.
    if (seenGroups.includes(i)) {
      continue;
    }
    for (let j = 0; j < INITIAL_SENTENCE_VARIANTS[i].length; j++) {
      const passage = INITIAL_SENTENCE_VARIANTS[i][j]["passage"];
      const alpha = INITIAL_SENTENCE_VARIANTS[i][j]["alpha"];
      const beta = INITIAL_SENTENCE_VARIANTS[i][j]["beta"];
      passageAndGroup.push({ passage, group: i, alpha, beta });
    }
  }
  const firstPassage = pickBandits(passageAndGroup, 1, "group");
  // Most initial passages have no conditional entry; without the fallback this threw at page
  // load (about 6% of loads) and left the page unable to accept typing.
  const conditionalAlphaBeta = INITIAL_SENTENCE_VARIANTS_CONDITIONAL[firstPassage[0].passage] || [];
  const passagesInConditional = conditionalAlphaBeta.map(p => p.passage);
  const updatePassageAndGroup = passageAndGroup
    .filter(p => !passagesInConditional.includes(p.passage) && p.group != firstPassage[0].group)
    .concat(conditionalAlphaBeta?.length > 0 ? conditionalAlphaBeta.map(p => ({ passage: p.passage, group: -1, alpha: p.alpha, beta: p.beta })) : []);

  const updatePassages = pickBandits(updatePassageAndGroup, 1, "group");

  return [firstPassage[0].passage, updatePassages[0].passage];
}

// Lanczos approximation of log-gamma function
function logGamma(z) {
  const cof = [
    76.18009172947146, -86.50532032941677,
    24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < cof.length; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  return Math.log(2.5066282746310005 * ser / x) - tmp;
}

// Lower regularized incomplete gamma function P(a, x)
function gammaP(a, x) {
  const EPS = 1e-8;
  const MAX_ITER = 100;

  if (x < 0 || a <= 0) return NaN;

  if (x === 0) return 0;

  if (x < a + 1) {
    // Series representation
    let ap = a;
    let sum = 1 / a;
    let delta = sum;
    for (let n = 1; n <= MAX_ITER; n++) {
      ap += 1;
      delta *= x / ap;
      sum += delta;
      if (Math.abs(delta) < Math.abs(sum) * EPS) break;
    }
    return sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  } else {
    // Continued fraction representation
    let b = x + 1 - a;
    let c = 1 / 1e-30;
    let d = 1 / b;
    let h = d;

    for (let i = 1; i <= MAX_ITER; i++) {
      let an = -i * (i - a);
      b += 2;
      d = an * d + b;
      if (Math.abs(d) < 1e-30) d = 1e-30;
      c = b + an / c;
      if (Math.abs(c) < 1e-30) c = 1e-30;
      d = 1 / d;
      const delta = d * c;
      h *= delta;
      if (Math.abs(delta - 1.0) < EPS) break;
    }

    return 1 - h * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
}

// Gamma CDF
function gammaCDF(x, shape, loc = 0, scale = 1) {
  if (x <= loc) return 0;
  return gammaP(shape, (x - loc) / scale);
}

function betacf(x, a, b) {
  const MAX_ITER = 100;
  const EPS = 1e-8;

  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - qab * x / qap;
  if (Math.abs(d) < EPS) d = EPS;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < EPS) d = EPS;
    c = 1 + aa / c;
    if (Math.abs(c) < EPS) c = EPS;
    d = 1 / d;
    h *= d * c;

    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < EPS) d = EPS;
    c = 1 + aa / c;
    if (Math.abs(c) < EPS) c = EPS;
    d = 1 / d;
    const del = d * c;
    h *= del;

    if (Math.abs(del - 1.0) < EPS) break;
  }

  return h;
}

function betaCDF(x, a, b, loc = 0, scale = 1) {
  const z = (x - loc) / scale;
  if (z <= 0) return 0;
  if (z >= 1) return 1;

  const bt = Math.exp(
    a * Math.log(z) + b * Math.log(1 - z) - Math.logBeta(a, b)
  );

  if (z < (a + 1) / (a + b + 2)) {
    return bt * betacf(z, a, b) / a;
  } else {
    return 1 - bt * betacf(1 - z, b, a) / b;
  }
}

// Add logBeta approximation
Math.logBeta = function (a, b) {
  return Math.lgamma(a)[0] + Math.lgamma(b)[0] - Math.lgamma(a + b)[0];
}

// Add lgamma function (Lanczos approx)
Math.lgamma = function (z) {
  const cof = [
    76.18009172947146, -86.50532032941677,
    24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < cof.length; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  return [-tmp + Math.log(2.5066282746310005 * ser / x), 0];
}

const FEATURES_RATE = {
  "hide-progress-bar": 0.0,
};

function fnv1a32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// A/B experiments.
// Registry of LIVE experiments. Assignment is a deterministic hash of
// (experiment name, userId), so it is stable across visits and independent
// between experiments. Every uploaded record carries the user's assignments in
// the `exp` field (e.g. "stats-card:treatment,other:control") so the
// analysis only counts users who actually ran this code.
// Force a variant for manual QA with ?exp=stats-card:treatment (tagged qa:1 and
// excluded from analysis).
// ---------------------------------------------------------------------------
const EXPERIMENTS = {
  // name: { variants: [...], weights: [...] }  (weights sum to 1)
  "continue-article": { variants: ["control", "treatment"], weights: [0.5, 0.5] },
  "stats-card": { variants: ["control", "treatment"], weights: [0.5, 0.5] },
  "intro-purpose": { variants: ["control", "treatment"], weights: [0.5, 0.5] },
  "text-level": { variants: ["control", "treatment"], weights: [0.5, 0.5] },
};

const AB_FORCED = (() => {
  const forced = {};
  try {
    const raw = new URLSearchParams(window.location.search).get('exp');
    if (raw) {
      raw.split(',').forEach(pair => {
        const [name, variant] = pair.split(':');
        if (EXPERIMENTS[name] && EXPERIMENTS[name].variants.includes(variant)) {
          forced[name] = variant;
        }
      });
    }
  } catch (e) { /* ignore */ }
  return forced;
})();

// FNV-1a followed by the murmur3 finaliser. Plain FNV-1a barely mixes its last few
// characters, which made experiments with similar names get nearly identical splits.
function abHash(str) {
  let h = fnv1a32(str);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function abVariant(name) {
  const experiment = EXPERIMENTS[name];
  if (!experiment) return "control";
  if (AB_FORCED[name]) return AB_FORCED[name];
  const v = abHash(`${name}::${userId}`) / 0x100000000;
  let cumulative = 0;
  for (let i = 0; i < experiment.variants.length; i++) {
    cumulative += experiment.weights[i];
    if (v < cumulative) return experiment.variants[i];
  }
  return experiment.variants[0];
}

function abTag() {
  if (!userId) return "";
  const parts = Object.keys(EXPERIMENTS).map(name => `${name}:${abVariant(name)}`);
  if (Object.keys(AB_FORCED).length > 0) parts.push("qa:1");
  return parts.join(",");
}

// How this user first reached the site: "ad" if they have ever landed from a paid click
// (Google Ads auto-tagging adds gclid/gbraid/wbraid; utm_medium=cpc/ppc/paid also counts),
// otherwise "organic". Remembered in this browser so later direct visits keep the label.
// Sent as the flat `acq` field so results can be split by ad and organic users.
const ACQ_IS_AD_LANDING = (() => {
  try {
    const params = new URLSearchParams(window.location.search);
    const medium = (params.get('utm_medium') || '').toLowerCase();
    return params.has('gclid') || params.has('gbraid') || params.has('wbraid') || ['cpc', 'ppc', 'paid', 'paidsearch'].includes(medium);
  } catch (e) {
    return false;
  }
})();
function abAcq() {
  try {
    if (ACQ_IS_AD_LANDING && localStorage.getItem('acq') !== 'ad') safeSetItem('acq', 'ad');
    return localStorage.getItem('acq') === 'ad' ? 'ad' : 'organic';
  } catch (e) {
    return ACQ_IS_AD_LANDING ? 'ad' : 'unknown';
  }
}

// Coarse device class, to learn how much traffic is touch-only.
function abDevice() {
  try {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const fine = window.matchMedia && window.matchMedia('(any-pointer: fine)').matches;
    return (coarse && !fine) ? "touch" : "desktop";
  } catch (e) {
    return "unknown";
  }
}

function isFeatureOn(userID, featureName) {
  const rate = FEATURES_RATE[featureName];
  if (typeof rate !== 'number') return false;
  const h = fnv1a32(`${userID}::${featureName}`);
  const v = h / 0xffffffff;
  return v < rate;
}

const STRATEGY_DESCRIPTIONS = {
  'most_common': 'most common letters (etaoinsr)',
  'punc': 'punctuation characters',
  'caps': 'capital letters',
  'lower': 'lowercase letters',
  'rare_letters': 'rare letters (z, x, q, k, v)',
  'home_row': 'letters on the home row of the keyboard',
  'top_row': 'letters on the top row of the keyboard',
  'bottom_row': 'letters on the bottom row of the keyboard',
  'pinky': 'letters typed by the pinky finger',
  'ring_pinky': 'letters typed by the ring or pinky finger',
  'left_hand': 'letters typed by the left hand',
  'right_hand': 'letters typed by the right hand',
  'numbers': 'numbers',
  'difficult_to_reach_letters': 'letters that are difficult to reach on the keyboard (y, t, b, z)',
  'repeat_bigrams': 'repeated letters',
  'left_hand_only_bigrams': 'pairs of letters that are typed repeatedly by the left hand (e.g. sd)',
  'right_hand_only_bigrams': 'pairs of letters that are typed repeatedly by the right hand (e.g. kl)',
  'alternate_hand_bigrams': 'pairs of letters that are typed alternately by the left and right hand (e.g. sk)',
  'same_finger_bigrams': 'pairs of letters that are typed with the same finger (e.g. ws)',
}

const STRATEGY_DESCRIPTIONS_SHORT = {
  'punc': 'punctuation',
  'caps': 'capital letters',
  'lower': 'lowercase',
  'rare_letters': 'rare letters',
  'home_row': 'home row letters',
  'top_row': 'top row letters',
  'bottom_row': 'bottom row letters',
  'pinky': 'letters typed by the pinky finger',
  'ring_pinky': 'letters typed by the ring or pinky finger',
  'left_hand': 'letters typed by the left hand',
  'right_hand': 'letters typed by the right hand',
  'numbers': 'numbers',
  'difficult_to_reach_letters': 'difficult to reach letters',
  'repeat_bigrams': 'repeated letters',
  'left_hand_only_bigrams': 'pair of letters for the left hand',
  'right_hand_only_bigrams': 'pair of letters for the right hand',
  'alternate_hand_bigrams': 'pair of letters for alternating hands',
  'same_finger_bigrams': 'pair of letters for the same finger',
}

const STRATEGY_DESCRIPTIONS_SHORTEST = {
  'most_common': 'most common',
  'punc': 'punctuation',
  'caps': 'capital',
  'lower': 'lowercase',
  'rare_letters': 'rare',
  'home_row': 'home row',
  'top_row': 'top row',
  'bottom_row': 'bottom row',
  'pinky': 'pinky',
  'ring_pinky': 'ring or pinky',
  'left_hand': 'left hand',
  'right_hand': 'right hand',
  'numbers': 'numbers',
  'difficult_to_reach_letters': 'difficult to reach',
  'repeat_bigrams': 'repeated',
  'left_hand_only_bigrams': 'left hand',
  'right_hand_only_bigrams': 'right hand',
  'alternate_hand_bigrams': 'alternating hands',
  'same_finger_bigrams': 'same finger',
}

// TODO may aswell also add simplify in a similar way??
class ErrorGroupSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "error-group";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    if (this.strategy == 'most_common') {
      return `Most of your errors come from the most common letters "etaoinsr". For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, we will simplify the passages so that you can focus on just these letters.`;
    }
    return `Typo dojo's analysis identifies ${STRATEGY_DESCRIPTIONS[this.strategy]} as a focus area for you. For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, passages that contain more ${STRATEGY_DESCRIPTIONS_SHORT[this.strategy]} will be prioritised.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: ErrorGroupSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${ErrorGroupSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }

}

class LetterErrorSelectionStrategy {
  static changesEveryRep = true;
  static prefix = "letter-error";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on the letters that will lead to the biggest improvement in your accuracy.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: LetterErrorSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${LetterErrorSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}

class ManyRepLetterErrorSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "many-rep-letter-error";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on the letter ${this.strategy} as this will have the biggest impact on your accuracy.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: ManyRepLetterErrorSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${ManyRepLetterErrorSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}


class ManyRepLetterSpeedSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "many-rep-letter-speed";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on the letter ${this.strategy}, as this is having the biggest impact on your speed.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: ManyRepLetterSpeedSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${ManyRepLetterSpeedSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}

class SpeedSelectionStrategy {
  static changesEveryRep = true;
  static prefix = "letter-speed";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on the letters that will lead to the biggest improvement in your speed.`;
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: SpeedSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${SpeedSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}
class WordsErrorSelectionStrategy {
  static changesEveryRep = true;
  static prefix = "words-error";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on words containing the letters that are having the biggest impact on your accuracy.`;
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: WordsErrorSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${WordsErrorSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}
class WordsSpeedSelectionStrategy {
  static changesEveryRep = true;
  static prefix = "words-speed";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on the words containing the letters that have the biggest impact on your speed.`;
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: WordsErrorSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${WordsErrorSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}

class ManyRepWordsErrorSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "many-rep-words-error";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on words containing the letter ${this.strategy} as this is having the biggest impact on your accuracy.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: ManyRepWordsErrorSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${ManyRepWordsErrorSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}
class ManyRepWordsSpeedSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "many-rep-words-speed";
  constructor(strategy) {
    this.strategy = strategy;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, typo dojo will focus on words containing the letter ${this.strategy} as this is having the biggest impact on your speed.`;
  }
  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: ManyRepWordsSpeedSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: `${ManyRepWordsSpeedSelectionStrategy.prefix}->${this.strategy}`,
      repCount: runHistory.length
    });
  }
}
class DefaultWithSpeedCursorFastSelectionStrategy {
  static prefix = "default-with-speed-cursor-fast";
  static changesEveryRep = false;
  constructor(wpm_adjustment) {
    this.wpm_adjustment = wpm_adjustment;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, Typo Dojo will add a ghost cursor that is faster than you at typing. Aim to keep up with it if you can even if it reduces your accuracy.`;
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: DefaultWithSpeedCursorFastSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      finishedDefaultPassages: finishedDefaultPassages,
      selectionStratedy: `${DefaultWithSpeedCursorFastSelectionStrategy.prefix}->${this.wpm_adjustment}`,
      repCount: runHistory.length
    });
  }
}
class DefaultWithSpeedCursorSlowSelectionStrategy {
  static prefix = "default-with-speed-cursor-slow";
  static changesEveryRep = false;
  constructor(wpm_adjustment) {
    this.wpm_adjustment = wpm_adjustment;
  }
  getStatsRepFooter() {
    return `For the next ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, Typo Dojo will add a ghost cursor that is slower than you at typing. Aim to keep up with it and use the extra time to focus on your accuracy.`;
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: DefaultWithSpeedCursorSlowSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      finishedDefaultPassages: finishedDefaultPassages,
      selectionStratedy: `${DefaultWithSpeedCursorSlowSelectionStrategy.prefix}->${this.wpm_adjustment}`,
      repCount: runHistory.length
    });
  }
}

class DefaultSelectionStrategy {
  static changesEveryRep = false;
  static prefix = "default";
  constructor() {
  }
  getStatsRepFooter() {
    return "";
  }

  sendGetNextPassagesMessage() {
    passageWorker.postMessage({
      type: 'get-next-passages',
      selectionMode: DefaultSelectionStrategy.prefix,
      upcomingPassages,
      recentPassages,
      errorLog,
      seenLog,
      errorCount,
      user_intro_acc,
      user_intro_wpm,
      highlight_error_pct: 0.1,
      userId: userId,
      selectionStratedy: null,
      finishedDefaultPassages: finishedDefaultPassages,
      repCount: runHistory.length
    });
  }
}
Array.prototype.random = function () {
  return this[Math.floor((Math.random()*this.length))];
}
const fastCursorSpeed = [1.02, 1.04, 1.03, 1.05, 1.06, 1.07].random();
const slowCursorSpeed = [0.65, 0.7, 0.75, 0.8, 0.85, 0.9].random();

const strategyModeLookup = {
  // [LetterErrorSelectionStrategy.prefix]: new LetterErrorSelectionStrategy("w"),
  // [SpeedSelectionStrategy.prefix]: new SpeedSelectionStrategy("1"),
  // [ErrorGroupSelectionStrategy.prefix]: new ErrorGroupSelectionStrategy("most_common"),
  // [ManyRepLetterErrorSelectionStrategy.prefix]: new ManyRepLetterErrorSelectionStrategy("w"),
  // [ManyRepLetterSpeedSelectionStrategy.prefix]: new ManyRepLetterSpeedSelectionStrategy("e"),
  // [WordsErrorSelectionStrategy.prefix]: new WordsErrorSelectionStrategy("w"),
  // [WordsSpeedSelectionStrategy.prefix]: new WordsSpeedSelectionStrategy("e"),
  // [ManyRepWordsErrorSelectionStrategy.prefix]: new ManyRepWordsErrorSelectionStrategy("w"),
  // [ManyRepWordsSpeedSelectionStrategy.prefix]: new ManyRepWordsSpeedSelectionStrategy("e"),
  [DefaultSelectionStrategy.prefix]: new DefaultSelectionStrategy(),
  [DefaultWithSpeedCursorFastSelectionStrategy.prefix]: new DefaultWithSpeedCursorFastSelectionStrategy(fastCursorSpeed),
  [DefaultWithSpeedCursorSlowSelectionStrategy.prefix]: new DefaultWithSpeedCursorSlowSelectionStrategy(slowCursorSpeed),
}

// Someone remind me why JS is a terrible programming language again...?
const manyRepStrategies = Object.keys(strategyModeLookup).filter(x => strategyModeLookup[x].constructor.changesEveryRep == false);

function getFocusText(passageStrategy) {
  if (!passageStrategy) {
    return null;
  }
  if (STRATEGY_DESCRIPTIONS_SHORTEST[passageStrategy]) {
    return `Focus: ${STRATEGY_DESCRIPTIONS_SHORTEST[passageStrategy]}`;
  }
  if (passageStrategy.includes("->")) {
    if (passageStrategy.split("->")[0] == DefaultWithSpeedCursorFastSelectionStrategy.prefix) {
      return `Focus: Speed`;
    }
    else if (passageStrategy.split("->")[0] == DefaultWithSpeedCursorSlowSelectionStrategy.prefix) {
      return `Focus: Accuracy`;
    }
    return `Focus: ${passageStrategy.split("->")[1]}`;
  }
  return null;
}

function setFocusText(strategy) {
  const focusText = getFocusText(strategy);

  const focusTextElement = document.getElementById('rep_focus');
  if (focusText) {
    focusTextElement.style.display = "block";
    focusTextElement.innerHTML = focusText;
  }
  else {
    focusTextElement.style.display = "none";
    focusTextElement.innerHTML = `Focus: N.A.`;
  }
}


function _suggestRepetitionStrategy(wpm, accuracy, wpm_percentile, accuracy_percentile, strategy) {
  let header = "";
  key = `${Math.round(wpm)},${Math.round(accuracy * 100)}`
  wpm = isNaN(wpm) ? 40 : wpm;
  accuracy = isNaN(accuracy) ? 0.9 : accuracy;
  wpm_percentile = isNaN(wpm_percentile) ? 0.5 : wpm_percentile;
  accuracy_percentile = isNaN(accuracy_percentile) ? 0.53 : accuracy_percentile;

  console.log(key, stats_rep_common_strings[key]);
  if (stats_rep_common_strings[key]) {
    header = stats_rep_common_strings[key];
  }
  else {
    header = `Over the last ${REPETION_STRATEGY_HISTORY_LENGTH_STR} reps, your words per minute have been ${Math.round(wpm)} and your accuracy has been ${Math.round(accuracy * 100)}%.`
  }

  if (strategy) {
    const footer = strategy.getStatsRepFooter();
    header = `${header} ${footer}`.trim();
  }
  return header;
}
function sampleOne(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function suggestErrorRepetitionStrategy(strategy) {
  prev_reps = runHistory.slice(0, REPETION_STRATEGY_HISTORY_LENGTH);
  const wpm = prev_reps.reduce((sum, run) => sum + run.wpm, 0) / prev_reps.length;
  const accuracy = prev_reps.reduce((sum, run) => sum + run.accuracy, 0) / prev_reps.length / 100;
  const wpm_percentile = gammaCDF(wpm, WPM_DISTRIBUTION_PARAMS.a, WPM_DISTRIBUTION_PARAMS.loc, WPM_DISTRIBUTION_PARAMS.scale);
  const error_rate_percentile = betaCDF(1 - accuracy, ERROR_RATE_DISTRIBUTION_PARAMS.a, ERROR_RATE_DISTRIBUTION_PARAMS.b, ERROR_RATE_DISTRIBUTION_PARAMS.loc, ERROR_RATE_DISTRIBUTION_PARAMS.scale);
  const accuracy_percentile = 1 - error_rate_percentile;
  return _suggestRepetitionStrategy(wpm, accuracy, wpm_percentile, accuracy_percentile, strategy);
}

let DEFAULT_PASSAGES = [
  "Stop repeating the same typos. Typo Dojo identifies patterns in your errors and builds drills to break them for good.",
  "While other apps force you to type random sequences of words, typo dojo immerses you in the authentic flow of language using sentences from trusted sources like Wikipedia.",
  "In today's digital age, exceptional touch typing is a game-changer. Every minute spent training with typo dojo makes you faster and more accurate."
].map(passage => ({ passage, source: 'default', group: 2 }));

let FALLBACK_PASSAGES = [
  'Tungsten is essential for some archaea. The following tungsten-utilizing enzymes are known:',
  'A dialdehyde is an organic chemical compound with two aldehyde groups. The nomenclature of dialdehydes have the ending -dial or sometimes -dialdehyde. Short aliphatic dialdehydes are sometimes named after the diacid from which they can be derived.',
  'The two-point form of the equation of a line can be expressed simply in terms of a determinant. There are two common ways for that.',
  'Alabama is 30th in size and borders four U.S. states: Mississippi, Tennessee, Georgia, and Florida. It also borders the Gulf of Mexico.',
  'The active end of a line used in making the knot. May also be called the "running end", "live end", or "tag end".',
  'Some aldehydes are substrates for aldehyde dehydrogenase enzymes which metabolize aldehydes in the body. There are toxicities associated with some aldehydes that are related to neurodegenerative disease, heart disease, and some types of cancer.',
  'Khan Tokhtamysh of the White Horde dethrones Mamai of the Blue Horde. The two hordes unite to form the Golden Horde.',
  'Disulfiram prevents the elimination of acetaldehyde by inhibiting the enzyme acetaldehyde dehydrogenase. Acetaldehyde is a chemical the body produces when breaking down ethanol. Acetaldehyde itself is the cause of many hangover symptoms from alcohol use.',
  "Barnett Jr., James F. Mississippi's American Indians. Jackson, MS: University Press of Mississippi, 2012.",
  'Aldehydes have properties that are diverse and that depend on the remainder of the molecule. Smaller aldehydes such as formaldehyde and acetaldehyde are soluble in water, and the volatile aldehydes have pungent odors.',
  'PROL An embeddable Prolog engine for Java. It includes a small IDE and a few libraries.',
  'A preordered class is a class equipped with a preorder. Every set is a class and so every preordered set is a preordered class.'
].map(passage => ({ passage, source: 'fallback' }))

let finishedDefaultPassages = false;
function safePassageVariants() {
  // Runs at script load, before the error listeners exist: a throw here kills the whole page.
  try {
    return getPassageVariants(DEFAULT_PASSAGES[0].passage, 2);
  } catch (e) {
    console.error("getPassageVariants failed", e);
    return [];
  }
}
let upcomingDefaultPassages = ([
  DEFAULT_PASSAGES[0].passage, ...safePassageVariants()
]).map(passage => ({ passage, source: 'default' }));
let upcomingPassages = upcomingDefaultPassages;
// Experiment intro-purpose: warm-up progress note during a new user's intro reps.
const INTRO_REPS = upcomingDefaultPassages.length;
let introCompleted = 0;
let introMissedKeys = {};
let introDoneNoteShown = false;
let currentPassageErrors = [];
let currentPassageErrorActualChar = [];
let currentPassageLetterTimesSec = [];
let skippedStatsRep = false;
// Experiment continue-article: prefetched next paragraph of the passage on screen.
let articleContinuation = null; // { from, passage }
let articleContinueAllowed = false; // true only while choosing the passage after a completed rep
let articleContinueChain = 0;
const ARTICLE_CONTINUE_MAX = 8;
// Experiment stats-card: the stats text shown in a card above a normal passage.
let statsCardText = null;
let statsCardShownAtRep = -1;
// Flat upload field marking passages shown by these experiments ("cont", "statscard").
let currentPassageFlag = "";
// Experiment text-level: "Text: Standard / Simple" control (Simple = lower case, no
// punctuation, topped up to at least the original length). The passage on screen may be
// the simplified text; selection, recent-passage and continuation logic use the original.
let textLevel = localStorage.getItem('textLevel') === 'simple' ? 'simple' : 'standard';
let currentPassageRaw = null;      // passage object as selected, before any transform
let currentPassageOriginal = null; // its untransformed text (null = same as targetText)
let user_intro_acc = Math.random() * (0.1 - 0.05) + 0.05;
let user_intro_wpm = Math.floor(Math.random() * (70 - 29 + 1)) + 29;
const REPETION_STRATEGY_HISTORY_LENGTH = 5;
const REPETION_STRATEGY_HISTORY_LENGTH_STR = "five";
let session_rep_count = 0;
let lastRepCompleted = false;
let predictiveErrorHighlight = localStorage.getItem('predictiveErrorHighlight') !== 'false';
let showStatsEvery5thRepetition = localStorage.getItem('showStatsEvery5thRepetition') !== 'false';
let onlyShowCursorAfterDelay = localStorage.getItem('onlyShowCursorAfterDelay') === 'true';
let hasSeenRepetitionStrategyUpdate = false;
const previousSelectionStrategies = [];
let errorLog = {
  'char': {},
  'bigram': {},
  'trigram': {},
  'quadgram': {}
};
let interestingErrorLog = {
  'char': {},
  'bigram': {},
  'trigram': {},
  'quadgram': {}
}
let errorCount = 0;
let seenLog = {
  'char': {},
  'bigram': {},
  'trigram': {},
  'quadgram': {}
};
let speedLog = {
  'char': {},
  'bigram': {},
  'trigram': {},
  'quadgram': {}
}
// Declared up front: it used to be an implicit global created only in window.onload, so a
// failure earlier in init left it undefined ("previousTypingData is not defined" at rep end).
let previousTypingData = [];
// Corrupt localStorage (e.g. a write cut off by a full quota) must not abort init.
function safeParseItem(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch (e) {
    console.warn("Discarding unreadable localStorage item", key);
    return null;
  }
}
let charErrorCount = 0;
let charTotalCount = 0;
let prevInputText = "";
let bgFlashOnError = false;
let userId = "";
let runHistory = [];
const MAX_HISTORY_DISPLAYED = 20;
let stats_rep_shown = false;
const lengthToNgram = {
  1: 'char',
  2: 'bigram',
  3: 'trigram',
  4: 'quadgram'
};
const ERROR_RATE_DISTRIBUTION_PARAMS = {
  a: 1.7202,
  b: 14.9972,
  loc: 0.0000,
  scale: 1.0000
}
const WPM_DISTRIBUTION_PARAMS = {
  a: 8.1095,
  loc: -9.3006,
  scale: 5.3861
}
let toHighlight = [];
let tooltip = null;
const errorTooltipClass = "error-tooltip";
let errorBoxIncludeFrequencyInCost = false;
// Add after other global variables
let darkMode = localStorage.getItem('darkMode') !== 'false';
let settingsOpen = false;
let soundOnError = false;
const errorSound = document.getElementById('errorSound');
let recentPassages = safeParseItem('recentPassages') || [];
const MAX_RECENT_PASSAGES = 70;
let currentPassageSource = localStorage.getItem('passageSource') || 'wikipedia';
let currentPassageSelectionStrategy = localStorage.getItem('selectionStratedy') || null;
let passageWorker = new Worker('passageWorker.js');
const selectionModeHistory = [];
passageWorker.postMessage({
  type: 'sourceChange',
  source: currentPassageSource
});
let settingTargetTextRef = { value: false };

let startTime = null;
let prevCharTime = null;
let cursorTimeoutId = null;
let targetText = 'Stop repeating the same typos. Typo Dojo identifies patterns in your errors and builds drills to break them for good.';
const textDisplay = document.getElementById('textDisplay');
const textDisplayContainer = document.querySelector(".text-display");
const inputArea = document.getElementById('inputArea');
// TODO bin the progress bar
const progressBar = document.getElementById('progressBar');
let currentSelectionStrategyMode = "default";
let previousRepSelectionStrategies = [];
let stats_rep_common_strings = {};
let currentPassageTimePerLetter = [];

let autoCursorIntervalId = null;
let autoCursorPosition = 0;
let autoCursorStarted = false;
let pausedCursor = false;
const SELECTION_STRATEGIES_WITH_CURSOR = [
  DefaultWithSpeedCursorFastSelectionStrategy.prefix,
  DefaultWithSpeedCursorSlowSelectionStrategy.prefix,
];
function updateSocialProof() {
  const socialProofElement = document.getElementById('socialProof');
  if (socialProofElement) {
    const socialProofNumber = HYPERPARAMS.TOTAL_USER_COUNT;
    let displayNumber;

    if (socialProofNumber >= 10000000) {
      // Tens of millions
      const tensOfMillions = (socialProofNumber / 10000000).toFixed(1);
      displayNumber = `${tensOfMillions}0 million`;
    } else if (socialProofNumber >= 1000000) {
      // Millions
      const millions = (socialProofNumber / 1000000).toFixed(1);
      displayNumber = `${millions} million`;
    } else if (socialProofNumber >= 10000) {
      // Tens of thousands
      const tensOfThousands = Math.floor(socialProofNumber / 10000);
      displayNumber = `${tensOfThousands}0,000+`;
    } else {
      // Fallback for smaller numbers
      displayNumber = socialProofNumber.toLocaleString();
    }

    socialProofElement.innerHTML = `Join <span class="social-proof-number">${displayNumber}</span> people improving their typing: just <span class="cta-text">start typing</span>...`;
  }
}

let leaveBeaconSent = false;
function recordUserLeaveText() {
  // beforeunload rarely fires on mobile browsers, so pagehide also calls this; send once.
  if (leaveBeaconSent) return;
  leaveBeaconSent = true;
  const data = {
    uid: userId,
    passage: targetText,
    errors: currentPassageErrors,
    errorChars: currentPassageErrorActualChar,
    letterTimesSec: currentPassageLetterTimesSec,
    source: currentPassageSource,
    timeTakenMs: (new Date() - startTime),
    selectionStratedy: currentPassageSelectionStrategy,
    exp: abTag(),
    dev: abDevice(),
    acq: abAcq(),
    pflag: currentPassageFlag,
    opts: abOpts()
  }
  if (window.location.hostname !== 'localhost' && window.location.hostname !== '') {
    navigator.sendBeacon('https://7awaj14h9h.execute-api.eu-west-2.amazonaws.com/default/record-user-leave-text', JSON.stringify(data));
  }
}

window.addEventListener('beforeunload', recordUserLeaveText);
window.addEventListener('pagehide', recordUserLeaveText);
// Restored from the back/forward cache: the user is back, so a later leave is a new one.
window.addEventListener('pageshow', (e) => { if (e.persisted) leaveBeaconSent = false; });


function trackRepetitionCompletion() {
  let completedTasks = localStorage.getItem('repetition_count') || 0;
  completedTasks++;
  safeSetItem('repetition_count', completedTasks);
  gtag('set', { 'repetition_count': completedTasks });
  gtag('event', 'repetition_completed', {
    'event_category': 'repetition',
    'event_label': 'Rep ' + completedTasks
  });

  const practiceDay = new Date().toISOString().slice(0, 10);
  const lastPracticeDay = localStorage.getItem('last_completed_practice_day');
  if (!lastPracticeDay || practiceDay > lastPracticeDay) {
    if (safeSetItem('last_completed_practice_day', practiceDay) && lastPracticeDay) {
      gtag('event', 'returning_practice_day');
    }
  }
}

function generateUserId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

async function persistTypingState() {
  const timeTakenMs = (new Date() - startTime);
  const data = {
    userId: userId,
    passage: targetText,
    source: currentPassageSource,
    errors: currentPassageErrors,
    letterTimesSec: currentPassageLetterTimesSec,
    errorChars: currentPassageErrorActualChar,
    timeTakenMs: timeTakenMs,
    selectionStratedy: currentPassageSelectionStrategy,
    exp: abTag(),
    dev: abDevice(),
    acq: abAcq(),
    pflag: currentPassageFlag,
    opts: abOpts()
  }
  if (window.location.hostname !== 'localhost' && window.location.hostname !== '') {
    const to_save = JSON.stringify(data);
    const response = await fetch("https://sfuwlmeqrd.execute-api.eu-west-2.amazonaws.com/default/typo-dojo-write-to-bucket", {
      method: 'POST',
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: userId })
    });
    const { uploadUrl } = await response.json();
    await fetch(uploadUrl, {
      method: 'PUT',
      body: to_save,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
}

function getTopErrors(includeFrequencyInCost) {
  let topErrorLetters = [];
  for (const ngram in errorLog) {
    if (ngram != 'char') {
      continue;
    }
    const countCostFunction = (char, errorCount) => (errorCount + 1) / (seenLog[ngram][char] + 1 * Object.keys(errorLog[ngram]).length);
    const frequencyCostFunction = (char, errorCount) => ((errorCount + 1) / (seenLog[ngram][char] + 1 * Object.keys(errorLog[ngram]).length)) * HYPERPARAMS.LETTER_FREQUENCY[char];
    const errorScores = Object.entries(errorLog[ngram])
      .filter(([char, errorCount]) => errorCount > 1 && seenLog[ngram][char] > 3 && char != undefined && char != null && char != 'undefined')
      .map(([char, errorCount]) => [char, includeFrequencyInCost ? frequencyCostFunction(char, errorCount) : countCostFunction(char, errorCount)]);
    const sortedErrorScores = errorScores.sort((a, b) => b[1] - a[1]);
    const worstLetters = sortedErrorScores.slice(0, 5);

    topErrorLetters.push(...worstLetters);
  }
  topErrorLetters = topErrorLetters.sort((a, b) => b[1] - a[1]);
  return topErrorLetters.slice(0, 5).map(([letterKey, _]) => {
    const ngramLength = lengthToNgram[letterKey.length];
    const errorCount = errorLog[ngramLength][letterKey];
    const seenCount = seenLog[ngramLength][letterKey];

    return {
      letter: letterKey,
      errorRate: errorCount / seenCount,
      seenCount: seenCount
    };
  });
}

function topErrorsToHtmlTable(includeFrequencyInCost) {
  const topErrors = getTopErrors(includeFrequencyInCost);
  if (topErrors.length == 0) {
    document.getElementById('topErrors').style.display = "none";
    return "";
  }
  document.getElementById('topErrors').style.display = "block";
  const errorListClass = 'error-list';
  const errorItemClass = 'error-item';
  const titleClass = "error-title";
  const tooltipText = (
    includeFrequencyInCost
      ? "Ordered also takes into account letter frequency."
      : "Ordered by error rate with correction factor for characters that haven't been seen much."
  );
  let html = `<div class="${errorListClass}" style="position: relative;">
  <div class="${errorTooltipClass}" style="position: absolute; display: none; visibility: hidden; opacity: 0; z-index: 1000;">
    ${tooltipText}
  </div>`;
  let title = includeFrequencyInCost ? "Most costly typos" : "Most common typos";
  html += `<div class="${titleClass}">${title}</div>`;

  for (const error of topErrors) {
    const errorRate = (error.errorRate * 100).toFixed(0);
    if (errorRate == "NaN") {
      continue;
    }
    html += `<div class="${errorItemClass}">
      <span class="error-char">${error.letter}</span>
      <span>${errorRate}%</span>
      <span>/${error.seenCount}</span>
    </div>`;
  }

  html += '</div>';
  return html;
}

function updateHistoryDisplay() {
  if (runHistory.length == 0) {
    document.getElementById('history').style.display = "none";
    return;
  }
  document.getElementById('history').style.display = "block";

  const historyDiv = document.getElementById('history');
  const width = 250;
  const height = 112;
  const margin = { top: 20, right: 20, bottom: 20, left: 5 };
  const filteredRunHistory = runHistory.slice(0, MAX_HISTORY_DISPLAYED);
  const maxWPM = filteredRunHistory.reduce((max, run) => Math.max(max, run.wpm), 0);
  const maxAccuracy = filteredRunHistory.reduce((max, run) => Math.max(max, run.accuracy), 0);
  const minWPM = filteredRunHistory.reduce((min, run) => Math.min(min, run.wpm), 1000);
  const minAccuracy = filteredRunHistory.reduce((min, run) => Math.min(min, run.accuracy), 100);
  const maxYaxisWPM = maxWPM;
  const maxYaxisAccuracy = Math.min(maxAccuracy, 100);
  const minYaxisWPM = minWPM;
  const minYaxisAccuracy = Math.max(minAccuracy, 0);

  let content;
  if (filteredRunHistory.length < 5) {
    // Show table for less than 5 runs
    content = `
      <table class="history-table">
        <thead>
          <tr>
            <th>WPM</th>
            <th>Accuracy</th>
          </tr>
        </thead>
        <tbody>
          ${filteredRunHistory.map(run => `
            <tr>
              <td>${run.wpm}</td>
              <td>${run.accuracy}%</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  } else {
    // Show two SVG graphs for 5+ runs
    content = `
      <div style="display: flex; gap: 20px;">
        <div>
          <div class="history-sub-title" style="text-align: center; margin-bottom: 5px;">
            WPM 
            <span style="font-size: 10px; color: var(--text-muted);">
              (<span style="font-weight: bold;font-size: 18px; color:#4A90E2;">—</span>passage difficulty adjusted<span class="info-icon">
                i
                <span class="info-tooltip">Some passages are more difficult than others. Analyzing every letter individually gives a better estimate of your true WPM.</span>
              </span>)
            </span>
          </div>
          <svg width="${width}" height="${height}">
            <g transform="translate(${margin.left},${margin.top})">
              <!-- Y axis -->
              <g class="y-axes">
                <line x1="15" y1="0" x2="15" y2="${height - margin.top - margin.bottom}" stroke="#666"/>
                <line x1="15" y1="${height - margin.top - margin.bottom}" x2="${width - margin.left - margin.right}" y2="${height - margin.top - margin.bottom}" stroke="#666"/>
                <text x="10" y="0" text-anchor="end" dominant-baseline="hanging" font-size="10" fill="#666">${Math.round(maxYaxisWPM)}</text>
                <text x="10" y="${height - margin.top - margin.bottom}" text-anchor="end" dominant-baseline="baseline" font-size="10" fill="#666">${Math.round(minYaxisWPM)}</text>
              </g>

              <!-- WPM data points -->
              ${[...filteredRunHistory].reverse().map((run, i) => {
      const x = (width - 15 - margin.left - margin.right) * (i / Math.max(filteredRunHistory.length - 1, 1));
      const yWPM = (height - margin.top - margin.bottom) * (1 - (run.wpm - minYaxisWPM) / (maxYaxisWPM - minYaxisWPM));
      // We'll generate the actual user WPM points and the estimated WPM line path.

      // Gather X/Y coords for the estimated WPM line
      const estWpmCoords = [...filteredRunHistory].reverse().map((run, i) => {
        const x = (width - 15 - margin.left - margin.right) * (i / Math.max(filteredRunHistory.length - 1, 1));
        const yCorrectedWPM = (height - margin.top - margin.bottom) * (1 - (run.estimatedWpm - minYaxisWPM) / (maxYaxisWPM - minYaxisWPM));
        return { x: x + 15, y: yCorrectedWPM, est: run.estimatedWpm };
      });

      const userPointSvg = [...filteredRunHistory].reverse().map((run, i) => {
        const x = (width - 15 - margin.left - margin.right) * (i / Math.max(filteredRunHistory.length - 1, 1));
        const yWPM = (height - margin.top - margin.bottom) * (1 - (run.wpm - minYaxisWPM) / (maxYaxisWPM - minYaxisWPM));
        return `
          <circle cx="${x + 15}" cy="${yWPM}" r="3" fill="#666666" 
            onmouseover="showTooltip(event, 'WPM: ${run.wpm}')"
            onmouseout="hideTooltip()"
          />
        `;
      }).join('');

      // Make the estimated WPM line (as an SVG path)
      const validCoords = estWpmCoords.filter(coord => !isNaN(coord.y));
      let estWpmLine = '';
      if (validCoords.length >= 2) {
        estWpmLine = `<path d="` + validCoords.map((p, idx) =>
          (idx === 0 ? 'M' : 'L') + ` ${p.x} ${p.y}`
        ).join(' ') + `" 
          fill="none" stroke="#4A90E2" stroke-width="2" opacity="0.9"
        />`;
      }

      // Optionally add small dots for hover tooltips on estimated line
      const estWpmHoverPoints = validCoords.map(
        (p) => `
          <circle cx="${p.x}" cy="${p.y}" r="2.5" fill="#4A90E2" opacity="0.0"
          onmouseover="showTooltip(event, 'Estimated True WPM: ${Math.round(p.est*100)/100}')"
            onmouseout="hideTooltip()"
          />
        `
      ).join('');

      return userPointSvg + estWpmLine + estWpmHoverPoints;
              }).join('')}
            </g>
          </svg>
        </div>
        <div style="width: 1px; background-color: var(--border-color); margin: 0 5px;"></div>

        <div>
          <div class="history-sub-title" style="text-align: center; margin-bottom: 5px;">Accuracy</div>
          <svg width="${width}" height="${height}">
            <g transform="translate(${margin.left},${margin.top})">
              <!-- Y axis -->
              <g class="y-axes">
                <line x1="15" y1="0" x2="15" y2="${height - margin.top - margin.bottom}" stroke="#666"/>
                <line x1="15" y1="${height - margin.top - margin.bottom}" x2="${width - margin.left - margin.right}" y2="${height - margin.top - margin.bottom}" stroke="#666"/>
                <text x="10" y="0" text-anchor="end" dominant-baseline="hanging" font-size="10" fill="#666">${Math.round(maxYaxisAccuracy)}</text>
                <text x="10" y="${height - margin.top - margin.bottom}" text-anchor="end" dominant-baseline="baseline" font-size="10" fill="#666">${Math.round(minYaxisAccuracy)}</text>
              </g>

              <!-- Accuracy data points -->
              ${[...filteredRunHistory].reverse().map((run, i) => {
      const x = (width - 15 - margin.left - margin.right) * (i / Math.max(filteredRunHistory.length - 1, 1));
      const yAcc = (height - margin.top - margin.bottom) * (1 - (run.accuracy - minYaxisAccuracy) / (maxYaxisAccuracy - minYaxisAccuracy));
      return `
                  <rect x="${x - 3 + 15}" y="${yAcc - 3}" width="6" height="6" fill="#666666"
                    onmouseover="showTooltip(event, 'Accuracy: ${run.accuracy}%')"
                    onmouseout="hideTooltip()"
                  />
                `;
    }).join('')}
            </g>
          </svg>
        </div>
      </div>`;
  }

  historyDiv.innerHTML = `
    <div class="history-title">Recent Runs</div>
    ${content}
  `;
}

function recordUserIntro() {
  if (runHistory.length != 3) {
    console.error("runHistory.length != 3 (", runHistory.length, ")");
    return;
  }

  const prevRuns = runHistory.slice(0, 3);
  const avgWPM = prevRuns.length > 0 ?
    prevRuns.reduce((sum, run) => sum + run.wpm, 0) / prevRuns.length : 0;
  const avgAccuracy = prevRuns.length > 0 ?
    prevRuns.reduce((sum, run) => sum + run.accuracy, 0) / prevRuns.length : 0;
  if (avgAccuracy > 30 && avgAccuracy <= 100 && avgWPM > 5 && avgWPM <= 150) {
    user_intro_acc = avgAccuracy / 100;
    user_intro_wpm = avgWPM;
    localStorage.setItem('user_intro_acc', user_intro_acc);
    localStorage.setItem('user_intro_wpm', user_intro_wpm);
  }
}


function choseNextSelectionMode() {
  const index = parseInt(session_rep_count / REPETION_STRATEGY_HISTORY_LENGTH);
  if (index % 2 == 0) {
    return "default";
  }

  const selectionModes = HYPERPARAMS.SELECTION_MODE_BANDITS.filter(sm => strategyModeLookup[sm.mode]);
  const defualtMean = 0.45;
  const priorStrength = 5;
  const extraSelectionModes = [
    { mode: DefaultWithSpeedCursorFastSelectionStrategy.prefix, alpha: defualtMean * priorStrength, beta: (1 - defualtMean) * priorStrength },
    { mode: DefaultWithSpeedCursorSlowSelectionStrategy.prefix, alpha: defualtMean * priorStrength, beta: (1 - defualtMean) * priorStrength },
  ];
  const previousTwoSelectionModes = selectionModeHistory.slice(-2);
  const availableSelectionModes = [...selectionModes, ...extraSelectionModes].filter(sm => !previousTwoSelectionModes.includes(sm.mode));
  console.log("availableSelectionModes", availableSelectionModes);
  const selectedMode = pickBandits(availableSelectionModes, 1, "mode")[0];
  console.log("selectedMode", selectedMode);
  return selectedMode.mode;
}

function getPassage() {
  if (!finishedDefaultPassages) {
    const nextPassage = upcomingDefaultPassages.shift();
    if (!nextPassage) {
      finishedDefaultPassages = true;
      recordUserIntro();
      document.getElementById('settings-speech-bubble').classList.add('visible');
      setTimeout(() => {
        document.getElementById('settings-speech-bubble').classList.remove('visible');
      }, 30000);
    }
    else {
      return nextPassage;
    }
  }
  if (session_rep_count == REPETION_STRATEGY_HISTORY_LENGTH && stats_rep_shown == false || (showStatsEvery5thRepetition && session_rep_count % REPETION_STRATEGY_HISTORY_LENGTH == 0 && session_rep_count != 0) && !skippedStatsRep) {
    // Experiment stats-card: treatment shows the same stats text in a card above a normal
    // passage (see showPassageExtras) instead of making it the passage to type.
    const statsCard = abVariant("stats-card") === "treatment";
    if (!statsCard || statsCardShownAtRep !== session_rep_count) {
      stats_rep_shown = true;
      currentSelectionStrategyMode = choseNextSelectionMode();
      selectionModeHistory.push(currentSelectionStrategyMode);
      const statsText = suggestErrorRepetitionStrategy(strategyModeLookup[currentSelectionStrategyMode]);
      if (!statsCard) {
        return { passage: statsText, source: "stats_rep" };
      }
      statsCardShownAtRep = session_rep_count;
      statsCardText = statsText;
      // The card announces a new practice mode. In control the typed stats rep gives the
      // worker time to deliver that mode's passages; here nothing does, so ask for them now
      // and end any article-continuation chain, which would otherwise keep serving the old
      // text for up to 8 more reps (found 2026-12-21: targeted reps were 12% of reps with
      // both treatments on, against 28-35% in the other three combinations).
      articleContinuation = null;
      articleContinueChain = 0;
      try {
        strategyModeLookup[currentSelectionStrategyMode].sendGetNextPassagesMessage();
      } catch (e) {
        console.error("stats-card: failed to request passages for the new mode", e);
      }
    }
  }

  // Experiment continue-article: after a completed wikipedia/sherlock rep, serve the next
  // paragraph of the same text (prefetched by showPassageExtras), up to 8 in a row.
  if (articleContinueAllowed && articleContinuation && articleContinuation.from === (currentPassageOriginal ?? targetText)
    && isDefaultPracticeMode()
    && articleContinueChain < ARTICLE_CONTINUE_MAX && !recentPassages.includes(articleContinuation.passage.passage)) {
    articleContinueChain++;
    const continued = articleContinuation.passage;
    articleContinuation = null;
    return continued;
  }
  articleContinueChain = 0;

  let nextPassage = upcomingPassages.shift();
  // Fall back in the case where upcomingPassagest is empty. Need to work out why.
  if (!nextPassage) {
    return fallbackPassage();
  }
  while (recentPassages.includes(nextPassage.passage)) {
    nextPassage = upcomingPassages.shift();
    if (!nextPassage) {
      return fallbackPassage();
    }
    if (upcomingPassages.length == 0) {
      return nextPassage;
    }
  }
  console.log("get passage", "---", nextPassage.passage, "---", targetText);
  return nextPassage;
}

// A fallback passage (used while the worker has delivered nothing): one not typed recently,
// else the least recently typed one. Picking at random used to repeat the passage just typed
// (found 2026-12-30: the smoke test hit it on unmodified code within 8-12 reps).
function fallbackPassage() {
  const fresh = FALLBACK_PASSAGES.filter(q => !recentPassages.includes(q.passage));
  if (fresh.length) return fresh[Math.floor(Math.random() * fresh.length)];
  return FALLBACK_PASSAGES.reduce((a, b) => (recentPassages.indexOf(b.passage) > recentPassages.indexOf(a.passage) ? b : a));
}

function setUpcomingPassages() {
  const startTime = performance.now();
  strategyModeLookup[currentSelectionStrategyMode].sendGetNextPassagesMessage();

  console.log(`Time taken to send message to worker: ${performance.now() - startTime}ms`);

  setTimeout(() => {
    setUpcomingPassages();
  }, 7_000);
}

passageWorker.onmessage = function (e) {
  try {
    if (e.data.type == 'error') {
      console.error(e.data.error);
      return;
    }
    if (e.data.type == 'suggestStrategy') {
      // TODO some more thought needed around the ones that can only except lowercase letters as this are not being updated frequently enough.
      if (e.data.strategyMode == SpeedSelectionStrategy.prefix) {
        strategyModeLookup[SpeedSelectionStrategy.prefix] = new SpeedSelectionStrategy(e.data.strategyChar);
        strategyModeLookup[WordsSpeedSelectionStrategy.prefix] = new WordsSpeedSelectionStrategy(e.data.strategyLetter);
        if (currentSelectionStrategyMode != ManyRepLetterSpeedSelectionStrategy.prefix) {
          strategyModeLookup[ManyRepLetterSpeedSelectionStrategy.prefix] = new ManyRepLetterSpeedSelectionStrategy(e.data.strategyChar);
        }
        if (currentSelectionStrategyMode != ManyRepWordsSpeedSelectionStrategy.prefix) {
          strategyModeLookup[ManyRepWordsSpeedSelectionStrategy.prefix] = new ManyRepWordsSpeedSelectionStrategy(e.data.strategyLetter);
        }
        passageWorker.postMessage({
          type: 'suggestStrategy',
          strategyMode: LetterErrorSelectionStrategy.prefix,
          interestingErrorLog: interestingErrorLog,
          seenLog: seenLog,
          speedLog: speedLog,
          previousRepSelectionStrategies: previousRepSelectionStrategies
        });
        return;
      }
      if (e.data.strategyMode == LetterErrorSelectionStrategy.prefix) {
        strategyModeLookup[LetterErrorSelectionStrategy.prefix] = new LetterErrorSelectionStrategy(e.data.strategyChar);
        strategyModeLookup[WordsErrorSelectionStrategy.prefix] = new WordsErrorSelectionStrategy(e.data.strategyLetter);
        if (currentSelectionStrategyMode != ManyRepLetterErrorSelectionStrategy.prefix) {
          strategyModeLookup[ManyRepLetterErrorSelectionStrategy.prefix] = new ManyRepLetterErrorSelectionStrategy(e.data.strategyChar);
        }
        if (currentSelectionStrategyMode != ManyRepWordsErrorSelectionStrategy.prefix) {
          strategyModeLookup[ManyRepWordsErrorSelectionStrategy.prefix] = new ManyRepWordsErrorSelectionStrategy(e.data.strategyLetter);
        }
        if (currentSelectionStrategyMode != ErrorGroupSelectionStrategy.prefix) {
          passageWorker.postMessage({
            type: 'suggestStrategy',
            strategyMode: ErrorGroupSelectionStrategy.prefix,
            interestingErrorLog: interestingErrorLog,
            seenLog: seenLog,
            previousRepSelectionStrategies: previousRepSelectionStrategies
          });
        }
        return;
      }
      if (e.data.strategyMode == ErrorGroupSelectionStrategy.prefix) {
        if (currentSelectionStrategyMode != ErrorGroupSelectionStrategy.prefix) {
          strategyModeLookup[ErrorGroupSelectionStrategy.prefix] = new ErrorGroupSelectionStrategy(e.data.strategy);
        }
        return;
      }

    }

    if (!e.data) {
      console.error("e.data is null");
      return;
    }
    // Experiment continue-article: keep the next paragraph only if its passage is still on screen.
    if (e.data.type == 'continuation') {
      if (e.data.from === (currentPassageOriginal ?? targetText) && e.data.passage) {
        articleContinuation = { from: e.data.from, passage: e.data.passage };
      }
      return;
    }
    if (e.data.type == 'get-next-passages') {
      upcomingPassages = e.data.res || FALLBACK_PASSAGES;
      if (upcomingPassages.length == 0) {
        upcomingPassages = FALLBACK_PASSAGES;
      }
      // refilter here because of race conditions
      upcomingPassages = upcomingPassages.filter(passage => !recentPassages.includes(passage.passage));
      safeSetItem('upcomingPassages', JSON.stringify(upcomingPassages));
    }

  } catch (error) {
    console.error('Error handling worker message:', error);
    // The console.error override will handle logging to S3
  }
};

// Add error handler for worker errors
passageWorker.onerror = function (error) {
  console.error('Worker error:', JSON.stringify(error));
  // The console.error override will handle logging to S3
};

function setupTopErrorsBox() {
  const topErrorsBox = document.getElementById('topErrors');
  topErrorsBox.innerHTML = topErrorsToHtmlTable(errorBoxIncludeFrequencyInCost);
  topErrorsBox.onclick = function () {
    errorBoxIncludeFrequencyInCost = !errorBoxIncludeFrequencyInCost;
    setupTopErrorsBox();
  };
}

async function loadStatsRepCommonStrings() {
  fetch(`https://jameshargreaves12.github.io/reference_data/stats_rep_common_strings_no_comparison.json`)
    .then(response => {
      if (!response.ok) {
        console.error('Network response was not ok', response);
      }
      return response.json();
    }).then(data => {
      stats_rep_common_strings = data;
    })
}

window.onload = function () {
  if (!localStorage.getItem('userId')) {
    localStorage.setItem('userId', generateUserId());
  }
  userId = localStorage.getItem('userId');
  if (isFeatureOn(userId, "hide-progress-bar")) {
    document.getElementById('progress-container').style.opacity = '0';
  }

  errorLog = safeParseItem('errorLog') || {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  interestingErrorLog = safeParseItem('interestingErrorLog') || {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  errorCount = Object.values(errorLog['char']).reduce((acc, curr) => acc + curr, 0);

  seenLog = safeParseItem('seenLog') || {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  speedLog = safeParseItem('speedLog') || {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  previousTypingData = safeParseItem('previousTypingData') || [];

  if (localStorage.getItem('upcomingPassages') != null) {
    finishedDefaultPassages = true;
  }

  user_intro_acc = localStorage.getItem('user_intro_acc') ? parseFloat(localStorage.getItem('user_intro_acc')) : user_intro_acc;
  user_intro_wpm = localStorage.getItem('user_intro_wpm') ? parseFloat(localStorage.getItem('user_intro_wpm')) : user_intro_wpm;

  upcomingPassages = safeParseItem('upcomingPassages') || DEFAULT_PASSAGES;
  // backwards compatibility
  if (upcomingPassages.length > 0 && typeof upcomingPassages[0] === 'string') {
    upcomingPassages = upcomingPassages.map(passage => ({ passage, source: 'unknown' }));
  }
  const p = applyTextLevel(getPassage());
  const { passage, source, highlightIndecies, selectionStratedy: currentPassageSelectionStratedy } = p;
  ewm_wpm = runHistory[0]?.ewm_wpm;
  if (SELECTION_STRATEGIES_WITH_CURSOR.includes(currentPassageSelectionStratedy?.split("->")[0])) {
    const adjust = parseFloat(currentPassageSelectionStratedy?.split("->")[1]) || 1;
    const wpm_for_typing = (ewm_wpm || user_intro_wpm || 40) * adjust;
    currentPassageTimePerLetter = getTimePerLetter(wpm_for_typing, passage);  
  }
  previousRepSelectionStrategies.unshift(currentPassageSelectionStratedy);
  setFocusText(currentPassageSelectionStratedy);
  targetText = passage;
  currentPassageSource = source;
  currentPassageSelectionStrategy = currentPassageSelectionStratedy;
  toHighlight = highlightIndecies;
  renderText();
  colorText("");
  showPassageExtras(p);
  setupTopErrorsBox();

  runHistory = safeParseItem('runHistory') || [];
  updateHistoryDisplay();

  setTimeout(() => {
    setUpcomingPassages();
  }, 5000);

  // Create tooltip element
  tooltip = document.createElement('div');
  tooltip.className = 'tooltip';
  document.body.appendChild(tooltip);

  // Initialize dark mode
  if (darkMode) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  else {
    document.documentElement.setAttribute('data-theme', 'light');
  }

  // Add dark mode toggle handler
  document.getElementById('darkModeToggle').addEventListener('click', () => {
    darkMode = !darkMode;
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    localStorage.setItem('darkMode', darkMode);
  });

  // Settings button click handler
  document.getElementById('settingsButton').addEventListener('click', (e) => {
    e.stopPropagation();
    settingsOpen = !settingsOpen;
    document.querySelector('#settingsDropdown').classList.toggle('active');
    if (document.getElementById('settings-speech-bubble').classList.contains('visible')) {
      document.getElementById('settings-speech-bubble').classList.remove('visible');
    }
  });

  // Close settings when clicking outside
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.settings-dropdown')) {
      settingsOpen = false;
      document.querySelector('.settings-dropdown').classList.remove('active');
    }
  });

  // Background flash toggle
  const bgFlashToggle = document.getElementById('bgFlashToggle');
  bgFlashToggle.checked = localStorage.getItem('bgFlashOnError') === 'true';
  bgFlashOnError = bgFlashToggle.checked;

  bgFlashToggle.addEventListener('change', (e) => {
    bgFlashOnError = e.target.checked;
    localStorage.setItem('bgFlashOnError', bgFlashOnError);
  });

  const predictiveErrorHighlightToggle = document.getElementById('predictiveErrorHighlightToggle');
  predictiveErrorHighlightToggle.checked = localStorage.getItem('predictiveErrorHighlight') !== 'false';
  predictiveErrorHighlight = predictiveErrorHighlightToggle.checked;

  predictiveErrorHighlightToggle.addEventListener('change', (e) => {
    predictiveErrorHighlight = e.target.checked;
    localStorage.setItem('predictiveErrorHighlight', predictiveErrorHighlight);
  });

  const showStatsEvery5thRepetitionToggle = document.getElementById('showStatsEvery5thRepetition');
  showStatsEvery5thRepetitionToggle.checked = localStorage.getItem('showStatsEvery5thRepetition') !== 'false';
  showStatsEvery5thRepetition = showStatsEvery5thRepetitionToggle.checked;

  showStatsEvery5thRepetitionToggle.addEventListener('change', (e) => {
    showStatsEvery5thRepetition = e.target.checked;
    localStorage.setItem('showStatsEvery5thRepetition', showStatsEvery5thRepetition);
  });

  const onlyShowCursorAfterDelayToggle = document.getElementById('onlyShowCursorAfterDelay');
  onlyShowCursorAfterDelayToggle.checked = localStorage.getItem('onlyShowCursorAfterDelay') === 'true';
  onlyShowCursorAfterDelay = onlyShowCursorAfterDelayToggle.checked;

  onlyShowCursorAfterDelayToggle.addEventListener('change', (e) => {
    onlyShowCursorAfterDelay = e.target.checked;
    localStorage.setItem('onlyShowCursorAfterDelay', onlyShowCursorAfterDelay);
  });


  // Preload and setup error sound
  errorSound.load();
  errorSound.volume = 0.3;

  // Sound toggle with localStorage
  const soundToggle = document.getElementById('soundToggle');
  soundToggle.checked = localStorage.getItem('soundOnError') === 'true';
  soundOnError = soundToggle.checked;

  soundToggle.addEventListener('change', (e) => {
    soundOnError = e.target.checked;
    localStorage.setItem('soundOnError', soundOnError);
    if (soundOnError) {
      errorSound.load();
    }
  });

  // Passage source selector
  document.getElementById('passageSourceButton').addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelector('.settings-dropdown:last-of-type').classList.toggle('active');
  });

  //  initial radio button state
  let cps = currentPassageSource;
  if (cps == "default" || !cps || cps == "unknown") {
    cps = "wikipedia";
  }
  if (document.querySelector(`input[name="passageSource"][value="${cps}"]`)) {
    document.querySelector(`input[name="passageSource"][value="${cps}"]`).checked = true;
  }

  // Handle passage source changes
  document.querySelectorAll('input[name="passageSource"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      currentPassageSource = e.target.value;
      localStorage.setItem('passageSource', currentPassageSource);
      passageWorker.postMessage({
        type: 'sourceChange',
        source: currentPassageSource
      });
      upcomingPassages = FALLBACK_PASSAGES;

    });
  });
  loadStatsRepCommonStrings();

  // Update social proof on page load
  if (runHistory.length == 0) {
    updateSocialProof();
  } else {
    document.getElementById('socialProof').style.display = 'none';
  }

  const topErrorsBox = document.getElementById('topErrors');

  topErrorsBox.onmouseenter = function () {
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.display = 'block';
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.visibility = 'visible';
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.opacity = '1';
  };
  topErrorsBox.onmouseleave = function () {
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.display = 'none';
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.visibility = 'hidden';
    topErrorsBox.querySelector(`.${errorTooltipClass}`).style.opacity = '0';
  };

}


function renderText() {
  let words = targetText.split(" ");
  let wordStartIndecies = [];

  for (let i = 0; i < words.length; i++) {
    wordStartIndecies.push(targetText.indexOf(words[i]) + i);
  }

  let html = '';

  for (let i = 0; i < targetText.length; i++) {
    let char = targetText[i];
    let highlight = toHighlight?.includes(i) && predictiveErrorHighlight;
    if (char === " ") {
      html += `<span id="char-${i}" class="letter space">&nbsp;</span></span><span class="word">`;
    } else {
      html += `<span id="char-${i}" class="letter ${highlight ? 'highlight' : ''}">${char}</span>`;
    }
  }
  textDisplay.innerHTML = html;
}

renderText();

function colorText(inputText) {

  for (let i = 0; i < targetText.length; i++) {

    const targetLetter = targetText[i];
    const charSpan = document.getElementById(`char-${i}`);
    let currentClasses = charSpan.className.replace(' correct', '').replace(' error', '').replace(' cursor', '') || '';
    if (!predictiveErrorHighlight) {
      currentClasses = currentClasses.replace('highlight', '');
      charSpan.className = currentClasses;
    }

    if (i >= inputText.length) {
      charSpan.className = currentClasses;
      continue;
    }
    const inputLetter = inputText[i];
    if (charSpan == null) {
      continue;
    }
    if (inputLetter == null) {
      charSpan.className = currentClasses.replace('letter', 'letter error');
    } else if (inputLetter === targetLetter) {
      if (!currentClasses.includes('highlight')) {
        currentClasses = currentClasses;
      }
      charSpan.className = currentClasses.replace('highlight', '').replace('letter', 'letter correct');

    } else {
      charSpan.className = currentClasses.replace('letter', 'letter error');
    }
  }
  const NextChar = document.getElementById(`char-${inputText.length}`);
  if (NextChar) {
    if (!onlyShowCursorAfterDelay || inputText.length == 0 || (new Date() - prevCharTime) > 1000) {
      NextChar.className = NextChar.className.replace('letter', 'letter cursor');
    } else {
      if (cursorTimeoutId) {
        clearTimeout(cursorTimeoutId);
      }
      cursorTimeoutId = setTimeout(() => {
        if (new Date() - prevCharTime > 1000) {
          NextChar.className = NextChar.className.replace('letter', 'letter cursor');
        }
      }, 1000);
    }
  }
}

function annotateEdits(typed, target) {
  const m = typed.length, n = target.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = typed[i - 1] === target[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }

  let i = m, j = n, out = [];
  while (i > 0 || j > 0) {
    // If current characters match, or both characters are the same double letter (second instance)
    if (
      i > 0 && j > 0 &&
      typed[i - 1] === target[j - 1] &&
      dp[i][j] === dp[i - 1][j - 1] &&
      target[j - 1] !== target[j - 2] && // double letter in target
      typed[i - 1] !== target[j - 2] // user doesn't have both double
    ) {
      out.push(target[j - 1]); i--; j--;
    }
    // Substitution
    else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      out.push("^"); i--; j--;
    }
    // Insertion in target (i.e., missing in typed)
    else if (j > 0 && dp[i][j] === dp[i][j - 1] + 1) {
      out.push("$");
      j--;
    }
    // Deletion from typed (i.e., extra in typed)
    else {
      out.push("#"); i--;
    }
  }

  res = out.reverse().join("");
  if (res.includes("$") || res.includes("#")) {
    console.log("JH-ES", res, dp);
  }
  return res;
}

document.addEventListener('keydown', (e) => {
  if (e.target.id == "feedbackMessage" || e.target.id == "feedbackEmail") {
    return;
  }
  inputArea.focus();
  if (e.key === 'Tab') {
    e.preventDefault();
  }
});

function countCharErrors(inputText, targetText) {
  let errorCount = 0;
  for (let i = 0; i < inputText.length; i++) {
    if (inputText[i] !== targetText[i]) {
      errorCount += 1;
    }
  }
  return errorCount;
}

function handleInput(e) {
  if (settingTargetTextRef.value) {
    return;
  }

  // Force cursor to end of input
  let inputText = inputArea.value;
  let i = inputText.length - 1;
  const end = inputArea.value.length;
  inputArea.setSelectionRange(end, end);

  // Handle empty input
  if (inputText.length === 0) {
    colorText(inputText);
    prevInputText = inputText;
    return;
  }


  if (!autoCursorStarted && e["inputType"] != "deleteContentBackward" && SELECTION_STRATEGIES_WITH_CURSOR.includes(currentPassageSelectionStrategy?.split("->")[0])) {
    autoCursorStarted = true;
    startAutoCursor();
  }


  if (e.data == ">" && targetText[i] != ".") {
    if (currentPassageSource == "stats_rep") {
      skippedStatsRep = true;
    }
    skipPassage();
    return;
  }

  if (e["inputType"] != "deleteContentBackward") {
    charTotalCount += 1;
  }
  // Start timer on first keystroke
  if (!startTime && inputText.length > 0) {
    startTime = new Date();
    prevCharTime = new Date();
  }
  // Update timing for new characters
  const dt = new Date();
  for (let charIndex = currentPassageLetterTimesSec.length; charIndex < inputText.length && charIndex < targetText.length; charIndex++) {
    const letterTimeSec = charIndex === 0 ? 0 : (dt - prevCharTime) / 1000;
    currentPassageLetterTimesSec.push(Math.round(letterTimeSec * 1000) / 1000); // seconds, rounded to 3 decimals

    const unigram = targetText[charIndex];
    if (speedLog['char'][unigram]) {
      speedLog['char'][unigram].unshift(letterTimeSec);
      speedLog['char'][unigram] = speedLog['char'][unigram].slice(0, 1000);
    }
    else {
      speedLog['char'][unigram] = [letterTimeSec];
    }
  }
  if (inputText.length > 0) {
    prevCharTime = dt;
  }
  const typedChar = inputText[i];

  // Process all characters that are new since last input (handles rapid typing, paste, etc.)
  const startIndex = Math.max(0, prevInputText.length);
  const endIndex = Math.min(inputText.length, targetText.length);
  if (pausedCursor && autoCursorPosition == inputText.length) {
    pausedCursor = false;
    moveCursor();
  }

  for (let charIndex = startIndex; charIndex < endIndex; charIndex++) {
    const currentTypedChar = inputText[charIndex];
    const currentTargetChar = targetText[charIndex];

    // Update n-gram tracking
    const currentUnigram = targetText[charIndex];
    const currentBigram = targetText.slice(charIndex - 1, charIndex + 1);
    const currentTrigram = targetText.slice(charIndex - 2, charIndex + 1);
    const currentQuadgram = targetText.slice(charIndex - 3, charIndex + 1);

    seenLog['char'][currentUnigram] = (seenLog['char'][currentUnigram] || 0) + 1;
    if (currentBigram.length > 1) {
      seenLog['bigram'][currentBigram] = (seenLog['bigram'][currentBigram] || 0) + 1;
    }
    if (currentTrigram.length > 2) {
      seenLog['trigram'][currentTrigram] = (seenLog['trigram'][currentTrigram] || 0) + 1;
    }
    if (currentQuadgram.length > 3) {
      seenLog['quadgram'][currentQuadgram] = (seenLog['quadgram'][currentQuadgram] || 0) + 1;
    }

    // Check for errors
    if (currentTypedChar !== null && currentTypedChar !== currentTargetChar) {
      charErrorCount += 1;
      if (soundOnError) {
        errorSound.currentTime = 0; // Reset sound to start
        errorSound.play();
      }

      // Add flash effect to body
      if (bgFlashOnError) {
        document.body.classList.add('flash-error');
        setTimeout(() => document.body.classList.remove('flash-error'), 300);
      }

      // Only interesting if not a repeated error and not preceeded by an error.
      const isNonInterestingError = currentPassageErrors.includes(charIndex) || currentPassageErrors.includes(charIndex - 1);

      currentPassageErrors.push(charIndex);
      currentPassageErrorActualChar.push(currentTypedChar);

      errorLog['char'][currentUnigram] = (errorLog['char'][currentUnigram] || 0) + 1;
      errorCount += 1;
      if (currentBigram.length > 1) {
        errorLog['bigram'][currentBigram] = (errorLog['bigram'][currentBigram] || 0) + 1;
      }
      if (currentTrigram.length > 2) {
        errorLog['trigram'][currentTrigram] = (errorLog['trigram'][currentTrigram] || 0) + 1;
      }
      if (currentQuadgram.length > 3) {
        errorLog['quadgram'][currentQuadgram] = (errorLog['quadgram'][currentQuadgram] || 0) + 1;
      }

      if (!isNonInterestingError) {
        interestingErrorLog['char'][currentUnigram] = (interestingErrorLog['char'][currentUnigram] || 0) + 1;
        if (currentBigram.length > 1) {
          interestingErrorLog['bigram'][currentBigram] = (interestingErrorLog['bigram'][currentBigram] || 0) + 1;
        }
      }
    }
  }
  if (typedChar == " ") {
    if (i < targetText.length && targetText[i + 1] == " ") {
      let targetPreviousWordStart = i - 1;
      while (targetPreviousWordStart > 0 && targetText[targetPreviousWordStart] != " ") {
        targetPreviousWordStart--;
      }
      let inputPreviousWordStart = i - 1;
      while (inputPreviousWordStart > 0 && inputText[inputPreviousWordStart] != " ") {
        inputPreviousWordStart--;
      }
      const currentWordTyped = inputText.slice(inputPreviousWordStart, i);
      const currentWordTarget = targetText.slice(targetPreviousWordStart, i + 1);
      if (!currentWordTyped.includes("$") && !currentWordTarget.includes("#")) {
        const edit_string = annotateEdits(currentWordTyped, currentWordTarget) + " ";
        if (edit_string.split('#').length + edit_string.split('$').length === 3 && edit_string.indexOf('^') === -1) {
          const beforeErrorCount = countCharErrors(inputText, targetText);
          inputText = inputText.slice(0, inputPreviousWordStart) + edit_string.replace(/#(.)/g, '#');
          const afterErrorCount = countCharErrors(inputText, targetText);
          if (afterErrorCount > beforeErrorCount) {
            console.error("1: afterErrorCount > beforeErrorCount");
          }
          charErrorCount += afterErrorCount - beforeErrorCount;
          inputArea.value = inputText;
          if (edit_string.split('$').length === 2) {
            // then we have added a char so need to makes the per letter timings the same.
            const lastDollarIndex = inputText.lastIndexOf('$');
            currentPassageLetterTimesSec.splice(lastDollarIndex, 0, -1);
          }
          else {
            const lastHashIndex = edit_string.lastIndexOf('#');
            if (lastHashIndex == -1) {
              console.error("lastHashIndex == -1");
            }
            currentPassageLetterTimesSec.splice(inputPreviousWordStart + lastHashIndex + 1, 1);
          }
        }
      }
    }
    if (i > 0 && targetText[i - 1] == " ") {
      let targetPreviousWordStart = i - 2;
      while (targetPreviousWordStart > 0 && targetText[targetPreviousWordStart] != " ") {
        targetPreviousWordStart--;
      }
      let inputPreviousWordStart = i - 1;
      while (inputPreviousWordStart > 0 && inputText[inputPreviousWordStart] != " ") {
        inputPreviousWordStart--;
      }
      const currentWordTyped = inputText.slice(inputPreviousWordStart, i);
      const currentWordTarget = targetText.slice(targetPreviousWordStart, i - 1);
      if (!currentWordTyped.includes("$") && !currentWordTarget.includes("#")) {
        const edit_string = annotateEdits(currentWordTyped, currentWordTarget) + " ";
        if (edit_string.split('#').length + edit_string.split('$').length === 3 && edit_string.indexOf('^') === -1) {
          const beforeErrorCount = countCharErrors(inputText, targetText);
          console.log("JH-ES", inputText.slice(inputPreviousWordStart.length), edit_string.replace(/#(.)/g, '#'))
          inputText = inputText.slice(0, inputPreviousWordStart) + edit_string.replace(/#(.)/g, '#');
          const afterErrorCount = countCharErrors(inputText, targetText);
          if (afterErrorCount > beforeErrorCount) {
            console.error("2: afterErrorCount > beforeErrorCount");
          }
          charErrorCount += afterErrorCount - beforeErrorCount;
          inputArea.value = inputText;
          if (edit_string.split('$').length === 2) {
            // then we have added a char so need to makes the per letter timings the same.
            const lastDollarIndex = inputText.lastIndexOf('$');
            currentPassageLetterTimesSec.splice(lastDollarIndex, 0, -1);
          }
          else {
            const lastHashIndex = edit_string.lastIndexOf('#');
            if (lastHashIndex == -1) {
              console.error("lastHashIndex == -1");
            }
            currentPassageLetterTimesSec.splice(inputPreviousWordStart + lastHashIndex + 1, 1);
          }
        }
      }
    }
  }
  colorText(inputText);

  prevInputText = inputText;
  // Update the progress bar width based on completion percentage
  let progress = Math.min((inputText.length / targetText.length) * 100, 100);
  progressBar.style.width = progress + "%";

  updateLiveMetrics();

  // When the user completes the passage
  if (inputText === targetText || (inputText.length >= targetText.length)) {
    persistTypingState();
    previousTypingData.push({
      passage: targetText,
      errors: currentPassageErrors,
      letterTimesSec: currentPassageLetterTimesSec,
      errorChars: currentPassageErrorActualChar,
    });
    saveErrorData();
    // Experiment intro-purpose: tally the keys missed in completed intro reps.
    if (!finishedDefaultPassages && abVariant("intro-purpose") === "treatment") {
      introCompleted++;
      currentPassageErrors.forEach(i => {
        const ch = (targetText[i] || "").toLowerCase();
        if (ch.trim()) introMissedKeys[ch] = (introMissedKeys[ch] || 0) + 1;
      });
    }


    settingTargetTextRef.value = true;
    setTimeout(() => {
      settingTargetTextRef.value = false;
      session_rep_count++;
      updateLiveMetrics();
      skippedStatsRep = false;
      lastRepCompleted = true;
      resetSession();
    }, 500); // brief pause before resetting
    trackRepetitionCompletion();
  }


  setupTopErrorsBox();
}

inputArea.addEventListener("paste", e => e.preventDefault());

inputArea.addEventListener('input', handleInput);

inputArea.addEventListener('keydown', function (e) {
  // Prevent left/right arrow keys and mouse clicks from moving cursor
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
  }
});

inputArea.addEventListener('mousedown', function (e) {
  // Prevent mouse clicks from moving cursor
  e.preventDefault();
  const end = this.value.length;
  this.setSelectionRange(end, end);
});

inputArea.addEventListener('select', function (e) {
  // Prevent text selection
  const end = this.value.length;
  this.setSelectionRange(end, end);
});

let ewm_wpm = undefined;

function wpm_to_letter_time_model(wpm, a, b, c, k) {
  return a / ((wpm + c) ** k) + b
}

function calculateMetrics() {
  // const timeElapsedMins = (new Date() - startTime) / 60000; // minutes
  const cappedPassageLetterTimes = currentPassageLetterTimesSec.map(t => Math.max(0, Math.min(t, 2))); // cap the time for a letter at 2 seconds ~ 6wpm
  const timeElapsedMins = cappedPassageLetterTimes.reduce((a, b) => a + b, 0) / 60;
  const charsPerWord = 5.0;
  let lettersTyped = currentPassageLetterTimesSec.length;
  let rawWpm = lettersTyped / charsPerWord / timeElapsedMins;
  let wpm = Math.round(rawWpm);
  const rawErrRate = charErrorCount / charTotalCount;
  const errRate_percentile = betaCDF(rawErrRate, HYPERPARAMS.ERROR_RATE_DISTRIBUTION_PARAMS.a, HYPERPARAMS.ERROR_RATE_DISTRIBUTION_PARAMS.b, HYPERPARAMS.ERROR_RATE_DISTRIBUTION_PARAMS.loc, HYPERPARAMS.ERROR_RATE_DISTRIBUTION_PARAMS.scale);
  const wpm_percentile = gammaCDF(rawWpm, HYPERPARAMS.WPM_DISTRIBUTION_PARAMS.a, HYPERPARAMS.WPM_DISTRIBUTION_PARAMS.loc, HYPERPARAMS.WPM_DISTRIBUTION_PARAMS.scale);
  let accuracy = Math.round((1 - rawErrRate) * 100);
  wpm = isNaN(wpm) || !isFinite(wpm) ? 0 : wpm;
  accuracy = isNaN(accuracy) || !isFinite(accuracy) ? 100 : accuracy;
  return { wpm, accuracy, errRate_percentile, wpm_percentile, rawWpm };
}

const liveMetricsWpm = document.getElementById('wpm');
const liveMetricsAccuracy = document.getElementById('accuracy');
const liveMetricsReps = document.getElementById('session_rep_count');
function updateLiveMetrics() {
  const metrics = calculateMetrics();
  const wpm = metrics.wpm;
  const accuracy = metrics.accuracy;
  liveMetricsWpm.textContent = `WPM: ${wpm}`;
  liveMetricsWpm.style.display = 'block';
  liveMetricsAccuracy.textContent = `Accuracy: ${accuracy}%`;
  liveMetricsAccuracy.style.display = 'block';
  if (session_rep_count > 0) {
    liveMetricsReps.textContent = `Reps: ${session_rep_count}`;
    liveMetricsReps.style.display = 'block';
  }
}

// Small transient message above the metrics row. Absolutely positioned so it never shifts the layout.
let repToastTimeoutId = null;
function showRepToast(text) {
  const metricsRow = document.getElementById('metrics');
  if (!metricsRow) return;
  let toast = document.getElementById('rep_toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'rep_toast';
    toast.style.cssText = 'position:absolute; left:0; bottom:100%; margin-bottom:0.6rem; font-size:1rem; white-space:nowrap; color:var(--correct-color); opacity:0; transition:opacity 0.4s ease; pointer-events:none;';
    metricsRow.style.position = 'relative';
    metricsRow.appendChild(toast);
  }
  toast.textContent = text;
  toast.style.opacity = '1';
  clearTimeout(repToastTimeoutId);
  repToastTimeoutId = setTimeout(() => { toast.style.opacity = '0'; }, 4000);
}

// Experiments continue-article and stats-card: after a passage is put on screen, show the
// note / card above it, set the pflag upload field, and prefetch the next paragraph.
function passageExtraElement(id, cssText) {
  let el = document.getElementById(id);
  if (!el) {
    const display = document.getElementById('textDisplay');
    if (!display || !display.parentNode) return null;
    el = document.createElement('div');
    el.id = id;
    el.style.cssText = cssText;
    display.parentNode.insertBefore(el, display);
  }
  return el;
}

// Article continuation only belongs to ordinary reading practice. In a targeted mode (words,
// letters, error groups) the next passage must come from that mode's own queue.
function isDefaultPracticeMode() {
  return String(currentSelectionStrategyMode || "default").startsWith("default");
}
function isDefaultPassage(p) {
  return !p.selectionStratedy || String(p.selectionStratedy).startsWith("default");
}

// Experiment intro-purpose: the note for the passage on screen, or null. Numbers are the
// user's own measured values from this session's intro reps.
function introPurposeText(p) {
  if (abVariant("intro-purpose") !== "treatment" || !p) return null;
  const missed = Object.entries(introMissedKeys).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);
  const runs = runHistory.slice(0, Math.min(introCompleted, 3));
  if (!finishedDefaultPassages && p.source === 'default') {
    const i = Math.max(1, Math.min(INTRO_REPS, INTRO_REPS - upcomingDefaultPassages.length));
    if (introCompleted === 0 || !runs.length) {
      return `Warm-up ${i} of ${INTRO_REPS}: Typo Dojo measures your speed and the keys you miss, then builds your practice from them.`;
    }
    const last = runs[0];
    return `Warm-up ${i} of ${INTRO_REPS}. Last one: ${Math.round(last.wpm)} WPM, ${Math.round(last.accuracy)}% accuracy.`
      + (missed.length ? ` Keys missed so far: ${missed.join(", ")}` : "");
  }
  if (finishedDefaultPassages && introCompleted > 0 && !introDoneNoteShown && runs.length) {
    introDoneNoteShown = true;
    const wpm = Math.round(runs.reduce((s, r) => s + r.wpm, 0) / runs.length);
    const acc = Math.round(runs.reduce((s, r) => s + r.accuracy, 0) / runs.length);
    return `Warm-up done: ${wpm} WPM, ${acc}% accuracy. From here, passages are picked using the keys you miss`
      + (missed.length ? `: ${missed.join(", ")}.` : ".");
  }
  return null;
}

function showPassageExtras(p) {
  const isContinuation = !!(p && p.continuation);
  const showCard = abVariant("stats-card") === "treatment" && statsCardText && statsCardShownAtRep === session_rep_count;
  const introText = introPurposeText(p);
  currentPassageFlag = [isContinuation ? "cont" : "", showCard ? "statscard" : "", introText ? "intro" : "",
    p && p.textSimple ? "simple" : ""].filter(Boolean).join(",");
  renderTextLevelControl();
  const introNote = passageExtraElement('intro_note', 'display:none; color:var(--text-secondary); font-size:1rem; margin-bottom:1rem;');
  if (introNote) {
    introNote.textContent = introText || "";
    introNote.style.display = introText ? 'block' : 'none';
  }

  const card = passageExtraElement('stats_card', 'display:none; color:var(--text-secondary); font-size:1rem; line-height:1.5; border:1px solid var(--border-color); border-radius:8px; padding:0.75rem 1rem; margin-bottom:1.5rem;');
  if (card) {
    card.textContent = showCard ? statsCardText : "";
    card.style.display = showCard ? 'block' : 'none';
  }
  const note = passageExtraElement('article_note', 'display:none; color:var(--text-muted); font-size:0.95rem; margin-bottom:1rem;');
  if (note) {
    note.textContent = isContinuation ? "Continued: the next paragraph of the text you just typed" : "";
    note.style.display = isContinuation ? 'block' : 'none';
  }

  articleContinuation = null;
  if (abVariant("continue-article") === "treatment" && p && (p.source === 'wikipedia' || p.source === 'sherlock')
    && !showCard && isDefaultPracticeMode() && isDefaultPassage(p)) {
    passageWorker.postMessage({
      type: 'get-continuation',
      passage: p.origPassage ?? p.passage,
      source: p.source,
      recentPassages,
      selectionStratedy: p.selectionStratedy ?? null,
      errorLog,
      seenLog,
      highlight_error_pct: 0.1
    });
  }
}

// Non-default user options in force, as a flat upload field (PLAYBOOK "User-facing options").
function abOpts() {
  return isTextSimple() ? "textsimple" : "";
}

// Experiment text-level: Simple text is only available to the treatment arm.
function isTextSimple() {
  return abVariant("text-level") === "treatment" && textLevel === "simple";
}

// Lower case, letters/digits/spaces only. Hyphens, dashes, slashes and line breaks become a
// space (so "well-known" stays two words); other punctuation is dropped. Returns the text
// and, for each original index, its new index (or -1 if the character was dropped).
function simplifyText(text) {
  let out = "";
  const map = new Array(text.length).fill(-1);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (/[\p{L}\p{N}]/u.test(ch)) {
      const lc = ch.toLowerCase();
      map[i] = out.length;
      out += lc.length === 1 ? lc : ch;
    } else if (/[\s\-‐-―\/]/.test(ch)) {
      if (out.length && out[out.length - 1] !== " ") {
        map[i] = out.length;
        out += " ";
      }
    }
  }
  while (out.endsWith(" ")) out = out.slice(0, -1);
  return { text: out, map };
}

// The passage to put on screen for p. In Simple mode the text is simplified and, because
// dropping punctuation shortens it, topped up with whole words from another queued passage
// of the same source (else any queued passage) until it is at least as long as the original
// (hard constraint: never shorten what users type). Also records the untransformed passage.
function applyTextLevel(p) {
  currentPassageRaw = p;
  currentPassageOriginal = p ? p.passage : null;
  if (!p || !p.passage || p.source === "stats_rep" || !isTextSimple()) return p;
  try {
    const { text, map } = simplifyText(p.passage);
    let out = text;
    if (out.length < p.passage.length) {
      // Last resort (queue empty while the worker loads): the built-in fallback passages.
      const ok = q => q && q.passage && q.passage !== p.passage;
      const pool = (upcomingPassages || []).filter(ok);
      const donors = pool.filter(q => q.source === p.source).reverse()
        .concat(pool.filter(q => q.source !== p.source).reverse(), (FALLBACK_PASSAGES || []).filter(ok));
      for (const donor of donors) {
        const words = simplifyText(donor.passage).text.split(" ").filter(Boolean);
        for (const w of words) {
          if (out.length >= p.passage.length) break;
          out += (out.length ? " " : "") + w;
        }
        if (out.length >= p.passage.length) break;
      }
    }
    if (!out.length) return p;
    const highlights = (p.highlightIndecies || []).map(i => map[i]).filter(i => i !== undefined && i >= 0);
    return { ...p, passage: out, highlightIndecies: highlights, origPassage: p.passage, textSimple: true };
  } catch (e) {
    console.error("text-level: simplify failed", e);
    return p;
  }
}

// Re-show the passage on screen under the current level, only if nothing has been typed yet.
function reapplyTextLevelToCurrentPassage() {
  if (!currentPassageRaw || (inputArea && inputArea.value) || startTime) return false;
  const p = applyTextLevel(currentPassageRaw);
  targetText = p.passage;
  toHighlight = p.highlightIndecies;
  if (SELECTION_STRATEGIES_WITH_CURSOR.includes(currentPassageSelectionStrategy?.split("->")[0])) {
    const adjust = parseFloat(currentPassageSelectionStrategy?.split("->")[1]) || 1;
    currentPassageTimePerLetter = getTimePerLetter((ewm_wpm || user_intro_wpm || 40) * adjust, targetText);
  } else {
    currentPassageTimePerLetter = Array(targetText.length).fill(0);
  }
  renderText();
  colorText("");
  currentPassageFlag = currentPassageFlag.split(",").filter(f => f && f !== "simple")
    .concat(p.textSimple ? ["simple"] : []).join(",");
  return true;
}

// The visible control, next to the Skip button. Created here so index.html need not change.
function renderTextLevelControl() {
  if (abVariant("text-level") !== "treatment") return;
  const skip = document.getElementById('nextPage');
  if (!skip || !skip.parentNode) return;
  let box = document.getElementById('text_level');
  if (!box) {
    box = document.createElement('div');
    box.id = 'text_level';
    box.style.cssText = 'display:flex; align-items:center; gap:0.35rem; margin-right:0.75rem; font-size:0.9rem; color:var(--text-secondary); white-space:nowrap;';
    box.title = 'Simple: lower case, no punctuation';
    const label = document.createElement('span');
    label.textContent = 'Text:';
    box.appendChild(label);
    [['standard', 'Standard'], ['simple', 'Simple']].forEach(([level, name]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.level = level;
      b.textContent = name;
      b.style.cssText = 'font:inherit; padding:0.15rem 0.6rem; border-radius:6px; cursor:pointer; border:1px solid var(--border-color); background:transparent; color:inherit;';
      // Never take focus: a focused button would toggle on the next space typed.
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', () => {
        if (textLevel !== level) {
          textLevel = level;
          safeSetItem('textLevel', level);
          const now = reapplyTextLevelToCurrentPassage();
          hint.textContent = now ? '' : '(from the next passage)';
          renderTextLevelControl();
        }
        if (inputArea) inputArea.focus();
      });
      box.appendChild(b);
    });
    const hint = document.createElement('span');
    hint.className = 'text-level-hint';
    hint.style.cssText = 'font-size:0.8rem; color:var(--text-muted);';
    box.appendChild(hint);
    skip.parentNode.insertBefore(box, skip);
  } else if (currentPassageRaw && !startTime) {
    const hint = box.querySelector('.text-level-hint');
    if (hint) hint.textContent = '';
  }
  box.querySelectorAll('button').forEach(b => {
    const on = b.dataset.level === textLevel;
    b.style.fontWeight = on ? '600' : 'normal';
    b.style.borderColor = on ? 'var(--text-secondary)' : 'var(--border-color)';
  });
}

// After a completed rep, say how it compared to the user's own history. Was experiment
// rep-feedback; shipped to everyone on the owner's decision, 2026-12-13.
function repFeedbackText(wpm, accuracy, previousRuns) {
  if (previousRuns.length < 3) return null;
  const recent = previousRuns.slice(0, 10);
  const avgWpm = recent.reduce((sum, run) => sum + run.wpm, 0) / recent.length;
  const avgAccuracy = recent.reduce((sum, run) => sum + run.accuracy, 0) / recent.length;
  const bestWpm = previousRuns.reduce((max, run) => Math.max(max, run.wpm), 0);
  if (wpm > bestWpm) {
    return `New personal best: ${wpm} WPM`;
  }
  if (wpm - avgWpm >= 1) {
    return `+${Math.round(wpm - avgWpm)} WPM vs your recent average`;
  }
  if (accuracy - avgAccuracy >= 1) {
    return `Accuracy up: ${accuracy}% (recent average ${Math.round(avgAccuracy)}%)`;
  }
  return null;
}

// localStorage writes must never throw: a QuotaExceededError used to abort the
// completion handler and leave heavy users stuck on a finished passage.
function safeSetItem(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

const MAX_PREVIOUS_TYPING_DATA = 50;
function saveErrorData() {
  // previousTypingData used to grow without bound and was what filled the quota.
  // Trim and write it first so the space is freed before the other writes.
  previousTypingData = previousTypingData.slice(-MAX_PREVIOUS_TYPING_DATA);
  if (!safeSetItem('previousTypingData', JSON.stringify(previousTypingData))) {
    previousTypingData = [];
    localStorage.removeItem('previousTypingData');
  }
  safeSetItem('errorLog', JSON.stringify(errorLog));
  safeSetItem('speedLog', JSON.stringify(speedLog));
  safeSetItem('seenLog', JSON.stringify(seenLog));
  safeSetItem('interestingErrorLog', JSON.stringify(interestingErrorLog));
}

function getEstimatedWpm(wpm, charSpeedLog) {
  const letterFrequency = HYPERPARAMS.LETTER_FREQUENCY;
  const com = 9;
  const alpha = 1 / (1 + com);
  let accum_weighted_mean_char_time = 0;
  let accum_priors = 0;
  let accum_means = 0;
  let sum_char_frequency = 0;
  let prior_char_times = {}
  let total_prior = 0;
  for (const char in letterFrequency) {
    const modelParams = HYPERPARAMS.WPM_TO_TYPE_TIME[char];
    prior_char_times[char] = wpm_to_letter_time_model(wpm, modelParams.a, modelParams.b, modelParams.c, modelParams.k);
    total_prior += letterFrequency[char] * prior_char_times[char];
  }
  const wpm_pred = 60 / total_prior / 5;
  // For extreme outliers this prior can be a bit off and so we just adjust it to make it more accurate.
  const adjustment = wpm / wpm_pred;
  for (const char in letterFrequency) {
    let charMeasurements = charSpeedLog[char] || [];
    charMeasurements = charMeasurements.map(x => Math.max(0, Math.min(x, 2))).filter(x => x > 0 && x < 2);
    const charFrequency = letterFrequency[char];
    const priorCharTime = prior_char_times[char] * adjustment;
    let posteriorCharTime = priorCharTime;
    // console.log("char", char, priorCharTime, charMeasurements.reduce((a, b) => a + b, 0) / charMeasurements.length);
    for (const charMeasurement of charMeasurements) {
      posteriorCharTime = alpha * charMeasurement + (1 - alpha) * posteriorCharTime;
    }
    accum_weighted_mean_char_time += charFrequency * posteriorCharTime;
    accum_priors += charFrequency * priorCharTime;
    if (charMeasurements.length > 0) {
      accum_means += charFrequency * charMeasurements.reduce((a, b) => a + b, 0) / charMeasurements.length;
    }
    else {
      accum_means += charFrequency * priorCharTime;
    }
    sum_char_frequency += charFrequency;
  }
  const weighted_mean_char_time = accum_weighted_mean_char_time / sum_char_frequency;
  console.log("accum_priors", 60 / (accum_priors/sum_char_frequency)/5, 60/5/(accum_means/sum_char_frequency), 60/5/(weighted_mean_char_time));
  const estimated_cps = 1 / weighted_mean_char_time;
  return 60 * estimated_cps / 5;
}

function getTimePerLetter(wpm, passage){
  const letterFrequency = HYPERPARAMS.LETTER_FREQUENCY;
  let total_frequency = 0;
  let weighted_mean_char_time = 0;
  const letterTimeLookup = {};
  for (const char in letterFrequency) {
    total_frequency += letterFrequency[char];
    const modelParams = HYPERPARAMS.WPM_TO_TYPE_TIME[char];
    letterTimeLookup[char] = wpm_to_letter_time_model(wpm, modelParams.a, modelParams.b, modelParams.c, modelParams.k);
    weighted_mean_char_time += letterFrequency[char] * letterTimeLookup[char];
  }
  weighted_mean_char_time /= total_frequency;
  const estimated_wpm = 60 / weighted_mean_char_time / 5;
  const adjustment = wpm / estimated_wpm;
  const timePerLetter = [];
  for (let i = 0; i < passage.length; i++) {
    const letter = passage[i];
    let time = 0;
    if (!letterTimeLookup[letter]) {
      time = Math.max(Object.values(letterTimeLookup)) * adjustment;
    }
    else {
      time = letterTimeLookup[letter] * adjustment;
    }
    timePerLetter.push(time);
  }
  console.log("timePerLetter", timePerLetter);
  console.log("wpm", wpm);
  return timePerLetter;
}

function skipPassage() {
  if (currentPassageSource == "stats_rep") {
    skippedStatsRep = true;
  }
  resetSession();
}

function stopAutoCursor() {
  if (autoCursorIntervalId !== null) {
    clearTimeout(autoCursorIntervalId);
    autoCursorIntervalId = null;
  }
  autoCursorPosition = 0;
  autoCursorStarted = false;
  
  // Remove all auto cursor elements
  const autoCursors = document.querySelectorAll('[data-auto-cursor="true"]');
  autoCursors.forEach(el => el.remove());
  
  // Also remove from class names as backup
  for (let i = 0; i < targetText.length; i++) {
    const charSpan = document.getElementById(`char-${i}`);
    if (charSpan) {
      charSpan.className = charSpan.className.replace(' auto-cursor', '');
    }
  }
}

let autoCursorBar = document.querySelector('[data-auto-cursor="true"]');

function moveCursor() {
  // !autoCursorBar: the rep ended and resetSession removed the bar while a move was pending
  // (smoke test 2026-12-30: "Cannot read properties of null (reading 'style')").
  if (pausedCursor || !autoCursorBar) {
    return;
  }
  const letterTimes = currentPassageTimePerLetter;
  let inputText = inputArea.value;

  if (autoCursorPosition >= inputText.length + 10) {
    pausedCursor = true;
  }

  if (autoCursorPosition <= inputText.length - 15) {
    pausedCursor = true;
    autoCursorPosition = Math.min(inputText.length + 10, targetText.length - 1);
  }

  // Position the auto cursor at the current character
  if (autoCursorPosition < targetText.length) {
    // Get the time for the current character (where we're moving to)
    const currentCharIndex = autoCursorPosition;
    const currentChar = document.getElementById(`char-${currentCharIndex}`);
    
    if (currentChar && currentCharIndex >= 0 && currentCharIndex < letterTimes.length) {
      const charRect = currentChar.getBoundingClientRect();
      const containerRect = textDisplayContainer.getBoundingClientRect();
      
      // Calculate position relative to the text display container
      const left = charRect.left - containerRect.left;
      const top = charRect.top - containerRect.top;
      
      // Set transition duration to match the time for moving to this character
      const transitionDuration = letterTimes[currentCharIndex] + 's';
      
      // Check if we're moving to a different line by comparing Y values
      const currentTop = parseFloat(autoCursorBar.style.top);
      const currentLeft = parseFloat(autoCursorBar.style.left);
      const yValueChanged = !isNaN(currentTop) && Math.abs(top - currentTop) > 0.5;
      const movingLeft = !isNaN(currentLeft) && left < currentLeft;
      
      // If moving from right to left (end of line to start of next line), don't animate
      if (movingLeft && yValueChanged) {
        // Line wrap - jump instantly without transition
        autoCursorBar.style.transition = 'none';
        autoCursorBar.style.left = left + 'px';
        autoCursorBar.style.top = top + 'px';
        // Force a reflow
        autoCursorBar.offsetHeight;
      } else {
        // Use smooth easing for line changes, linear for same line
        if (yValueChanged) {
          // Line change (but not wrapping) - use ease-out for smoother vertical movement
          autoCursorBar.style.transition = `left ${transitionDuration} ease-out, top ${transitionDuration} ease-out`;
        } else {
          // Same line - use linear for consistent horizontal movement
          autoCursorBar.style.transition = `left ${transitionDuration} linear, top ${transitionDuration} linear`;
        }
        
        // Force a reflow to ensure transition is applied
        autoCursorBar.offsetHeight;
        
        // Use requestAnimationFrame to ensure smooth transition
        requestAnimationFrame(() => {
          if (!autoCursorBar) return; // rep ended (resetSession removed the bar) before this frame
          autoCursorBar.style.left = left + 'px';
          autoCursorBar.style.top = top + 'px';
        });
      }
    }
    
    // Schedule next move - use the same duration as the transition
    const delayMs = letterTimes[currentCharIndex] * 1000;
    autoCursorPosition++;
    
    if (autoCursorPosition < targetText.length) {
      autoCursorIntervalId = setTimeout(moveCursor, delayMs);
    } else {
      // Hide cursor when it reaches the end after transition completes
      const finalDelay = letterTimes[currentCharIndex] * 1000;
      setTimeout(() => {
        if (autoCursorBar) {
          autoCursorBar.style.display = 'none';
        }
      }, finalDelay);
    }
  }
}

function startAutoCursor() {
  autoCursorPosition = 0;
  
  // If the passage length doesn't match, create a default list
  if (currentPassageTimePerLetter.length !== targetText.length) {
    currentPassageTimePerLetter = currentPassageTimePerLetter
      .slice(0, targetText.length)
      .concat(Array(targetText.length - currentPassageTimePerLetter.length).fill(currentPassageTimePerLetter[currentPassageTimePerLetter.length - 1]));
  }

  if (!autoCursorBar && textDisplayContainer) {
    autoCursorBar = document.createElement('span');
    autoCursorBar.className = 'auto-cursor';
    autoCursorBar.setAttribute('data-auto-cursor', 'true');
    textDisplayContainer.appendChild(autoCursorBar);
  }
  
  if (!autoCursorBar || !textDisplayContainer) {
    return;
  }
  
  // Make sure it's visible
  autoCursorBar.style.display = 'block';
  
  // Set initial position without transition
  const firstChar = document.getElementById(`char-0`);
  if (firstChar) {
    const charRect = firstChar.getBoundingClientRect();
    const containerRect = textDisplayContainer.getBoundingClientRect();
    const left = charRect.left - containerRect.left;
    const top = charRect.top - containerRect.top;
    autoCursorBar.style.transition = 'none';
    autoCursorBar.style.left = left + 'px';
    autoCursorBar.style.top = top + 'px';
  }  
  // Start the cursor movement after initial position is set
  if (targetText.length > 1) {
    // Move to second character to start animation
    autoCursorPosition = 1;
    moveCursor();
  }
}

function resetSession() {
  document.getElementById('socialProof').style.display = 'none';

  if (autoCursorStarted || autoCursorBar) {
    pausedCursor = false;
    autoCursorStarted = false;
    autoCursorBar.remove();
    autoCursorBar = null;
  }
  

  if (startTime) {
    const metrics = calculateMetrics();
    const wpm = metrics.wpm;
    const accuracy = metrics.accuracy;

    if (wpm > 0 && accuracy > 0 && wpm < 1000 && accuracy <= 100) {
      const prevRuns = runHistory.slice(0, 10);
      const avgWPM = prevRuns.length > 0 ?
        prevRuns.reduce((sum, run) => sum + run.wpm, 0) / prevRuns.length : 0;
      const avgAccuracy = prevRuns.length > 0 ?
        prevRuns.reduce((sum, run) => sum + run.accuracy, 0) / prevRuns.length : 0;

      // Flash WPM
      const wpmElement = document.getElementById('wpm');
      wpmElement.className = wpm > avgWPM ? 'flash-good' : 'flash-bad';
      // Reset animation by removing and re-adding the class
      setTimeout(() => wpmElement.className = '', 1000);

      // Flash Accuracy
      const accuracyElement = document.getElementById('accuracy');
      accuracyElement.className = accuracy > avgAccuracy ? 'flash-good' : 'flash-bad';
      setTimeout(() => accuracyElement.className = '', 1000);
      if (ewm_wpm === undefined) {
        ewm_wpm = metrics.rawWpm;
      }
      else {
        const com = 5
        const alpha = 1 / (1 + com)
        ewm_wpm = alpha * metrics.rawWpm + (1 - alpha) * ewm_wpm
      }
    
      const estimatedWpm = getEstimatedWpm(ewm_wpm, speedLog['char']);

      if (lastRepCompleted) {
        if (currentPassageSource != "stats_rep") {
          const feedback = repFeedbackText(wpm, accuracy, runHistory);
          if (feedback) showRepToast(feedback);
        }
      }

      runHistory.unshift({ wpm, accuracy, startTime, duration: new Date() - startTime, ewm_wpm, estimatedWpm });
    }
    safeSetItem('runHistory', JSON.stringify(runHistory));
    updateHistoryDisplay();
  }

  articleContinueAllowed = lastRepCompleted; // Experiment continue-article: only after a completed rep
  lastRepCompleted = false;

  // Stop auto cursor if running
  stopAutoCursor();

  // Reset state for a new session
  prevInputText = "";
  charErrorCount = 0;
  charTotalCount = 0;
  startTime = null;
  prevCharTime = null;
  currentPassageLetterTimesSec = [];
  currentPassageErrors = [];
  currentPassageErrorActualChar = [];
  // Add current passage to recent list
  if (targetText) {
    recentPassages.unshift(currentPassageOriginal ?? targetText);
    recentPassages = recentPassages.slice(0, MAX_RECENT_PASSAGES);
    safeSetItem('recentPassages', JSON.stringify(recentPassages));
  }

  const nextP = applyTextLevel(getPassage());
  articleContinueAllowed = false;
  const { passage, source, highlightIndecies, selectionStratedy: currentPassageSelectionStratedy } = nextP;
  let wpm_for_typing;
  if (SELECTION_STRATEGIES_WITH_CURSOR.includes(currentPassageSelectionStratedy?.split("->")[0])) {
    const adjust = parseFloat(currentPassageSelectionStratedy?.split("->")[1]) || 1;
    wpm_for_typing = (ewm_wpm || user_intro_wpm || 40) * adjust;
    currentPassageTimePerLetter = getTimePerLetter(wpm_for_typing, passage);
  }
  else {
    currentPassageTimePerLetter = Array(passage.length).fill(0);
  }

  previousRepSelectionStrategies.unshift(currentPassageSelectionStratedy);
  setFocusText(currentPassageSelectionStratedy);
  targetText = passage;
  currentPassageSource = source;
  currentPassageSelectionStrategy = currentPassageSelectionStratedy;
  toHighlight = highlightIndecies;
  renderText();
  colorText("");
  showPassageExtras(nextP);
  inputArea.value = "";
  progressBar.style.width = "0%";
  
  // Reset auto cursor state - it will start when user types
  autoCursorStarted = false;
  
  passageWorker.postMessage({
    type: 'suggestStrategy',
    strategyMode: SpeedSelectionStrategy.prefix,
    speedLog: speedLog,
    previousRepSelectionStrategies: previousRepSelectionStrategies
  });
}

function showTooltip(event, text) {
  const rect = event.target.getBoundingClientRect();
  tooltip.textContent = text;
  tooltip.style.opacity = '1';
  tooltip.style.left = (rect.left + rect.width / 2 - tooltip.offsetWidth / 2) + 'px';
  tooltip.style.top = (rect.top - tooltip.offsetHeight - 8) + 'px';
}

function hideTooltip() {
  tooltip.style.opacity = '0';
}

function resetStats() {
  // Reset error and seen logs
  errorLog = {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  errorCount = 0;
  seenLog = {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };
  interestingErrorLog = {
    'char': {},
    'bigram': {},
    'trigram': {},
    'quadgram': {}
  };

  // Reset run history
  runHistory = [];

  // Clear localStorage
  localStorage.removeItem('errorLog');
  localStorage.removeItem('seenLog');
  localStorage.removeItem('interestingErrorLog');
  localStorage.removeItem('speedLog');
  localStorage.removeItem('runHistory');
  localStorage.removeItem('repetition_count');

  // Update UI
  setupTopErrorsBox();
  updateHistoryDisplay();

  // Flash feedback
  document.getElementById('resetStats').classList.add('flash-good');
  setTimeout(() => document.getElementById('resetStats').classList.remove('flash-good'), 300);
}

// Add event listener after window load
// Store original console.error to avoid infinite loops
const originalConsoleError = console.error;

// Centralized error logging function
function logErrorToS3(error, source = 'main_app') {
  try {
    if (window.location.hostname === 'localhost' || window.location.hostname === '') {
      originalConsoleError('Error would be sent to S3:', error);
      return;
    }

    const errorData = {
      uid: userId,
      timestamp: new Date().toISOString(),
      error: {
        message: error.message,
        stack: error.stack,
        filename: error.filename,
        lineno: error.lineno,
        colno: error.colno,
        type: error.type || 'unknown_error'
      },
      userAgent: navigator.userAgent,
      url: window.location.href,
      source: source
    };

    navigator.sendBeacon('https://214nbnmwmc.execute-api.eu-west-2.amazonaws.com/default/error-log', JSON.stringify(errorData));
  } catch (sendError) {
    originalConsoleError('Failed to send error to S3:', sendError);
  }
}

const logFeedbackToS3 = (feedback) => {
  try {
    const data = {
      uid: userId,
      timestamp: new Date().toISOString(),
      feedback: feedback
    };
    if (window.location.hostname === 'localhost' || window.location.hostname === '') {
      console.log('Feedback would be sent to S3:', JSON.stringify(data));
      return;
    }

    navigator.sendBeacon('https://fhh4l7u7d7.execute-api.eu-west-2.amazonaws.com/default/feedback-log', JSON.stringify(data));
  } catch (sendError) {
    originalConsoleError('Failed to send feedback to S3:', sendError);
  }
}

// Override console.error to automatically log all errors
console.error = function (...args) {
  // Call original console.error first
  originalConsoleError.apply(console, args);

  try {
    // Only log to S3 if it looks like an actual Error object or error message
    const firstArg = args[0];
    if (firstArg instanceof Error) {
      logErrorToS3({
        message: firstArg.message,
        stack: firstArg.stack,
        filename: 'unknown',
        lineno: 0,
        colno: 0,
        type: 'console_error_object'
      });
    } else if (typeof firstArg === 'string' && (
      firstArg.toLowerCase().includes('error') ||
      firstArg.toLowerCase().includes('failed') ||
      firstArg.toLowerCase().includes('exception')
    )) {
      logErrorToS3({
        message: args.join(' '),
        stack: new Error().stack,
        filename: 'unknown',
        lineno: 0,
        colno: 0,
        type: 'console_error_string'
      });
    }
  } catch (interceptError) {
    originalConsoleError('Error in console.error interceptor:', interceptError);
  }
};

// Global error handler for the main app. From here on this file reports errors itself; the
// inline script in index.html covers everything before this point.
window.__appErrorReportingReady = true;
window.addEventListener('error', (event) => {
  console.error('Global error:', event.error);
  // The console.error override will handle logging to S3
});

// Global unhandled promise rejection handler
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
  // The console.error override will handle logging to S3
});

// Feedback Dialog functionality
function openFeedbackModal() {
  const modal = document.getElementById('feedbackModal');
  modal.style.display = 'block';
  document.body.style.overflow = 'hidden'; // Prevent background scrolling

  // Auto-focus the textarea
  setTimeout(() => {
    const textarea = document.getElementById('feedbackMessage');
    if (textarea) {
      textarea.focus();
    }
  }, 100); // Small delay to ensure modal is fully rendered
}

function closeFeedbackModal() {
  const modal = document.getElementById('feedbackModal');
  modal.style.display = 'none';
  document.body.style.overflow = 'auto'; // Restore scrolling
  // Reset form
  document.getElementById('feedbackForm').reset();
}

function handleFeedbackSubmission(event) {
  event.preventDefault();

  const message = document.getElementById('feedbackMessage').value.trim();
  const email = document.getElementById('feedbackEmail').value.trim();

  // Validate required fields
  if (!message) {
    alert('Please share your thoughts on how we can improve Typo Dojo.');
    return;
  }

  const feedbackData = {
    message: message,
    email: email
  };

  // Disable submit button to prevent double submission
  const submitButton = document.getElementById('submitFeedback');
  submitButton.disabled = true;
  submitButton.textContent = 'Sending...';

  // Send feedback to S3
  logFeedbackToS3(feedbackData);

  // Show success message and close modal
  setTimeout(() => {
    closeFeedbackModal();
    submitButton.disabled = false;
    submitButton.textContent = 'Send Feedback';
  }, 100);
}

window.addEventListener('load', () => {
  document.getElementById('resetStats').addEventListener('click', resetStats);

  // Feedback dialog event listeners
  const feedbackButton = document.getElementById('feedbackButton');
  const closeButton = document.getElementById('closeFeedbackModal');
  const cancelButton = document.getElementById('cancelFeedback');
  const feedbackForm = document.getElementById('feedbackForm');
  const modal = document.getElementById('feedbackModal');

  if (feedbackButton) {
    feedbackButton.addEventListener('click', openFeedbackModal);
  }

  if (closeButton) {
    closeButton.addEventListener('click', closeFeedbackModal);
  }

  if (cancelButton) {
    cancelButton.addEventListener('click', closeFeedbackModal);
  }

  if (feedbackForm) {
    feedbackForm.addEventListener('submit', handleFeedbackSubmission);
  }

  // Close modal when clicking outside of it
  if (modal) {
    modal.addEventListener('click', (event) => {
      if (event.target === modal) {
        closeFeedbackModal();
      }
    });
  }

  // Close modal with Escape key
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal && modal.style.display === 'block') {
      closeFeedbackModal();
    }
  });
});
