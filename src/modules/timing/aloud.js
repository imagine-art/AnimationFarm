// How a number sounds, so that a caption with "1976" stays up while the voice says "nineteen seventy six".
// aloud   In: a word or a line of the script   Out: the same text with its numbers written as English words
// This only measures how long the words take. It is never shown or read out.
const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = '- - twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const GROUPS = ['', 'thousand', 'million', 'billion', 'trillion'];
const MONEY = { $: 'dollars', '€': 'euros', '£': 'pounds', '¥': 'yen', '₹': 'rupees' };
const UNITS = {
  'km/h': 'kilometres per hour',
  mph: 'miles per hour',
  km: 'kilometres',
  cm: 'centimetres',
  mm: 'millimetres',
  kg: 'kilograms',
};
const ZEROS = [0x0660, 0x06f0, 0x0966]; // where the digits of other scripts start
const LONGEST = 15; // digits. A longer number is a code, which is read digit by digit

const list = (...words) => words.filter(Boolean).join(' ');
const digits = (text) => Array.from(text, (digit) => ONES[digit]).join(' ');
const small = (n) => (n < 20 ? ONES[n] : list(TENS[Math.floor(n / 10)], n % 10 && ONES[n % 10]));
const hundreds = (n) => (n < 100 ? small(n) : list(ONES[Math.floor(n / 100)], 'hundred', n % 100 && small(n % 100)));

function whole(text) {
  if (text.length > LONGEST || /^0\d/.test(text)) return digits(text);
  const parts = [];
  for (let end = text.length, i = 0; end > 0; end -= 3, i++) {
    const n = Number(text.slice(Math.max(0, end - 3), end));
    if (n) parts.unshift(list(hundreds(n), GROUPS[i]));
  }
  return parts.join(' ') || ONES[0];
}
// "nineteen seventy six", "nineteen oh five", "nineteen hundred"
function year(text) {
  const [first, last] = [Number(text.slice(0, 2)), Number(text.slice(2))];
  return list(small(first), last ? last < 10 && 'oh' : 'hundred', last && small(last));
}

function number(text) {
  const [front, after] = text.replaceAll(',', '').split('.');
  const isYear = !after && /^(1[1-9]|20[1-9])\d+$/.test(text) && text.length === 4;
  return list(isYear ? year(front) : whole(front), after && `point ${digits(after)}`);
}

export function aloud(text) {
  const plain = text.replace(
    /[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f]/g,
    (c) => c.charCodeAt(0) - ZEROS.findLast((zero) => c.charCodeAt(0) >= zero),
  );
  if (!/\d/.test(plain)) return text;
  return plain
    .replace(/([$€£¥₹])(\d[\d,]*(?:\.\d+)?)/g, (_, sign, amount) => `${amount} ${MONEY[sign]}`)
    .replace(/(\d)\s?%/g, '$1 percent')
    .replace(/(\d)\s?(km\/h|mph|km|cm|mm|kg)\b/g, (_, digit, unit) => `${digit} ${UNITS[unit]}`)
    .replace(/(\d):(?=\d)/g, '$1 ')
    .replace(/(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g, number)
    .trim();
}
