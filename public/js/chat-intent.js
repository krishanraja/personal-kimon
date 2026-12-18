// What a chat message is, before anything is sent anywhere. Pure: no DOM,
// no network. The phone and the server use the same rules.
//
// Kimon's own chats (Dec 2026 audit): most were not medical questions. He
// looked things up in his record ("show me my doctor's report", "how is my
// bp trending"), told Leffy how he was ("I'm feeling well", "I felt dizzy
// standing up"), or gave a command ("Log out"). Only those that are really
// questions about health need the model, and only some of those need the web.
//
// kind:
//   'command'  do it: { cmd: 'letter' | 'logout' }
//   'record'   answer from his record on the phone: { topic: 'bp' | 'cholesterol' | 'tablets' | 'letter' | 'next' }
//   'feeling'  how he is: { mood: 'well' } or { mood: 'unwell', symptom: SYMPTOMS id }
//   'chat'     small talk or thanks
//   'question' everything else: the model answers
const t = s => String(s || '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

// Asking why, whether or what to do is a medical question even when it
// names his numbers: the model answers those, with his record in hand.
const ADVICE = /\b(why|should|safe|cause[sd]?|caus|worr|dangerous|bad for|good for|what does .* mean|mean for|normal|too (high|low)|lower it|bring it down|treat|diet|eat|exercise)\b/;

const TOPICS = [
  // His blood pressure readings, as he has logged them.
  ['bp', /\b(bp|blood ?pressure|readings?|my numbers?)\b/, /\b(trend\w*|how('s| is| has| have| are| was)|going|doing|been|lately|this (week|month)|last (week|month|reading)|average|latest|recent|show|summary|overall|steady|up or down)\b/],
  ['cholesterol', /\b(cholesterol|ldl|lipids?)\b/, /\b(my|his|her|what('s| is| was)|where|level|number|goal|target|last|latest|result|show|how('s| is))\b/],
  ['tablets', /\b(tablets?|pills?|meds|medicines?|medications?)\b/, /\b(did (i|he)|have (i|he)|has he|taken|ticked|take today|this week|missed|how many days)\b/],
  ['next', /\b(next step|what('s| is) next|what now|my plan|his plan|the plan|what('s| is) the plan|what do i do next|what should happen next)\b/, /./],
  ['letter', /\b(letter|report|specialist|cardiologist|results?)\b/, /\b(what did|what does|say|said|show|summar|read|my|his)\b/],
];

const COMMANDS = [
  ['logout', /^(please )?(log|sign) ?(me )?out\b/],
  ['letter', /^(please )?(can you |could you )?(show|open|bring up|find|read) (me )?(my|his|the|dad's|kimon's)? ?(doctor's |doctors |cardiologist's |cardiologists |heart doctor's |specialist's )?(letter|report|results?)\b/],
  // The starter "My doctor's letter", and the same said short.
  ['letter', /^(my|his|dad's|kimon's|the) (doctor's |doctors |cardiologist's |cardiologists |specialist's )?(letter|report)[.!?]*$/],
];

// Symptom words, in the order the red-flag rules care about them.
const SYMPTOM_WORDS = [
  ['chest', /\b(chest|angina)\b/],
  ['breath', /\b(breath|breathless|puffed|winded)\b/],
  ['dizzy', /\b(dizz\w*|light-?headed|faint\w*|giddy|vertigo)\b/],
  ['racing', /\b(racing|flutter\w*|palpitat\w*|pounding|skipp\w*)\b/],
  ['tired', /\b(tired|exhausted|weak|no energy|fatigue\w*)\b/],
  ['swelling', /\b(swollen|swelling|puffy ankles?)\b/],
];
const FIRST_PERSON = /^(i|i'm|i've|i am|i have|i had|i was|i felt|i feel|i get|i got|my |feeling|been|got|had|today i|this morning i|last night i)\b/;
const WELL = /^(i('m| am)|feeling|i feel|i'm feeling|all|doing|still)? ?(feeling )?(really |pretty |very |quite )?(well|good|fine|great|ok|okay|alright|all good|better|much better|not bad)\b[\s.!,]*(today|thanks|thank you|now|again)?[\s.!]*$/;
const SMALL = /^(hi|hello|hey|yia sou|thanks|thank you|cheers|ok|okay|good|great|bye|goodnight|good night|good morning|ta)\b[\s.!,a-z]{0,20}$/;

export function intentOf(message, { patient = false } = {}) {
  const m = t(message);
  if (!m) return { kind: 'chat' };
  for (const [cmd, re] of COMMANDS) if (re.test(m)) return { kind: 'command', cmd };
  if (WELL.test(m)) return { kind: 'feeling', mood: 'well' };
  // Only the person himself can report a symptom in his own words.
  if (patient && FIRST_PERSON.test(m) && !/\?\s*$/.test(m)) {
    const hit = SYMPTOM_WORDS.find(([, re]) => re.test(m));
    if (hit) return { kind: 'feeling', mood: 'unwell', symptom: hit[0] };
  }
  if (SMALL.test(m)) return { kind: 'chat' };
  if (!ADVICE.test(m)) {
    // A few words naming the thing ("My blood pressure") is asking for it.
    const short = m.split(' ').length <= 4;
    for (const [topic, subject, ask] of TOPICS) if (subject.test(m) && (short || ask.test(m))) return { kind: 'record', topic };
  }
  return { kind: 'question' };
}

// The open web is for questions about health, treatment, costs and
// services. Never for his own numbers, how he feels, commands or small talk,
// and never for a photo (the photo is the evidence).
const ASKS = /^(what|why|how|when|where|which|who|is|are|can|could|should|do|does|did|will|would|may|might|tell me|explain|any)\b|\?\s*$/;
const HEALTH = /\b(heart|arter\w*|calcium|plaque|statin\w*|rosuvastatin|atorvastatin|ezetimibe|cholesterol|ldl|lp\(a\)|lipoprotein|blood|pressure|aspirin|medicines?|tablets?|pills?|drugs?|supplements?|tests?|scans?|angiogram|ct|echo|stress|ecg|diet|food|eat\w*|drink\w*|alcohol|wine|coffee|exercis\w*|walk\w*|gym|swim\w*|sleep|weight|symptoms?|pain|dizz\w*|breath\w*|gout|surgery|stent|bypass|cost\w*|pbs|medicare|specialist|gp|doctor|hospital|trials?|guidelines?|treat\w*|side effects?|travel|fly\w*|sex|stairs|lifting)\b/;
export function needsWeb(message, { patient = false, image = false } = {}) {
  if (image) return false;
  const i = intentOf(message, { patient });
  if (i.kind !== 'question') return false;
  const m = t(message);
  // A statement ("Gout is starting to settle") or a question about how he
  // is doing needs his record and the care guide, not the web.
  return ASKS.test(m) && HEALTH.test(m);
}
