// Scripts in other languages: which language it is, and the pictures, moods and places that its words give.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { languageOf, loadWords, picturesFor, planScenes } from '../src/modules/plan/index.js';
import { fold, LANGUAGES, listOf } from '../src/modules/plan/lists.js';

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const pictures = read('../src/modules/pictures/pictures.json');
const vocabulary = Object.fromEntries(Object.entries(pictures).map(([name, p]) => [name, p.tags]));
const plan = (script, options) => planScenes({ script, vocabulary, ...options });
const icons = (scene) => scene.props.map((p) => p.icon);
const FILES = { es: 'spanish', fr: 'french', de: 'german', pt: 'portuguese', hi: 'hindi', ur: 'urdu' };
const SENTENCES = read('./sentences-in-other-languages.json');

// The same story: a dog runs home, a sad line at night, a doctor in the city, coffee in the kitchen, a loss, a happy end.
const STORY = {
  en: 'The dog ran home.\nHe was sad because the house was dark at night.\nA doctor drove to the city in a car.\nShe drinks coffee in the kitchen.\nThe company lost a lot of money.\nFinally the dog was happy.',
  es: 'El perro corrió a casa.\nEstaba triste porque la casa estaba oscura por la noche.\nUn médico condujo a la ciudad en un coche.\nElla bebe café en la cocina.\nLa empresa perdió mucho dinero.\nAl final el perro estaba feliz.',
  fr: 'Le chien a couru à la maison.\nIl était triste car la maison était sombre la nuit.\nUn médecin a conduit jusqu’à la ville en voiture.\nElle boit du café dans la cuisine.\nL’entreprise a perdu beaucoup d’argent.\nEnfin le chien était heureux.',
  de: 'Der Hund rannte nach Hause.\nEr war traurig, weil das Haus nachts dunkel war.\nEin Arzt fuhr mit dem Auto in die Stadt.\nSie trinkt Kaffee in der Küche.\nDie Firma verlor viel Geld.\nEndlich war der Hund glücklich.',
  pt: 'O cachorro correu para casa.\nEle estava triste porque a casa estava escura à noite.\nUm médico dirigiu até a cidade de carro.\nEla bebe café na cozinha.\nA empresa perdeu muito dinheiro.\nFinalmente o cachorro ficou feliz.',
  hi: 'कुत्ता घर भागा।\nवह उदास था क्योंकि रात में घर अंधेरा था।\nएक डॉक्टर कार से शहर गया।\nवह रसोई में कॉफी पीती है।\nकंपनी ने बहुत पैसा खो दिया।\nआखिर में कुत्ता खुश था।',
  ur: 'کتا گھر بھاگا۔\nوہ اداس تھا کیونکہ رات کو گھر اندھیرا تھا۔\nایک ڈاکٹر گاڑی میں شہر گیا۔\nوہ باورچی خانے میں کافی پیتی ہے۔\nکمپنی نے بہت پیسہ کھو دیا۔\nآخر میں کتا خوش تھا۔',
};

test('the words of a language are loaded once, when a script needs them', async () => {
  const [scene] = plan(STORY.es).scenes;
  assert.deepEqual([icons(scene), scene.actors[0].emotion], [[], 'neutral']); // no English words by mistake
  for (const script of [STORY.en, 'Il pane è sul tavolo e non so perché.', ''])
    assert.equal(loadWords(script), undefined);
  assert.equal(listOf('es').things.size, 0);

  const coming = loadWords(STORY.es);
  assert.equal(loadWords('¿Dónde está el perro de mi hermana?'), coming, 'the same file is not asked for twice');
  await coming;
  assert.equal(loadWords(STORY.es), undefined);
  assert.deepEqual(icons(plan(STORY.es).scenes[0]), ['dog', 'home']);
  assert.equal(listOf('de').things.size, 0, 'the other languages stay where they are');
  await Promise.all(Object.values(STORY).map(loadWords));
});

test('the same story gets the same places and moods in every language, and a picture in every scene', () => {
  const english = plan(STORY.en);
  const look = ({ scenes }) => scenes.map((s) => [s.setting, s.actors[0].emotion, s.actors[0].pose]);
  for (const [language, script] of Object.entries(STORY)) {
    const board = plan(script);
    assert.equal(languageOf(script), language);
    assert.deepEqual(look(board), look(english), language);
    assert.deepEqual(icons(board.scenes[0]), ['dog', 'home'], language);
    assert.deepEqual(icons(board.scenes[3]).toSorted(), ['coffee', 'tools-kitchen'], language);
    assert.ok(
      board.scenes.every((scene) => scene.props.length),
      language,
    );
  }
});

test('at least 18 of 20 sentences in each language get pictures that a person would accept', (t) => {
  for (const language of LANGUAGES) {
    const { scenes } = planScenes({ lines: SENTENCES.map((s) => s[language]), vocabulary });
    const wrong = scenes.filter((scene, i) => {
      const { good, none } = SENTENCES[i];
      return scene.props.length ? !icons(scene).every((name) => good.includes(name)) : !none;
    });
    t.diagnostic(`${language}: ${scenes.length - wrong.length} of ${scenes.length} right`);
    for (const scene of wrong) t.diagnostic(`${scene.line} => ${icons(scene).join(', ') || 'nothing'}`);
    assert.ok(wrong.length <= 2, `${language}: ${wrong.length} wrong`);
  }
});

test('a word that is spelled like an English one keeps its own meaning', () => {
  const scene = (script) => plan(`${script}\n${script}`).scenes[0];
  const mood = (script) => scene(script).actors[0].emotion;
  assert.deepEqual([icons(scene('Die Sonne scheint.')), mood('Die Sonne scheint.')], [['sun'], 'neutral']);
  assert.deepEqual([icons(scene('J’achète du pain frais.')), mood('J’achète du pain frais.')], [['bread'], 'neutral']);
  assert.deepEqual(icons(scene('Das war ein schöner Tag.')), ['calendar']);
  assert.deepEqual(icons(scene('Je reste car il pleut.')), ['cloud-rain']);
  assert.deepEqual(icons(scene('El sol sale por la mañana.')), ['sun', 'sunrise']);
});

test('a phrase that means something else gets no picture', () => {
  assert.deepEqual(icons(plan('Il est en train de lire dans le salon.').scenes[0]), ['book']);
  assert.deepEqual(icons(plan('No estoy de acuerdo con ella y no lo voy a hacer.').scenes[0]), []);
  assert.deepEqual(icons(plan('Das alte Tor ist aus Eisen und sehr schwer.').scenes[0]), []);
  // "Enough", "it happened" and "that is all" are not coffee, wind and a bus.
  assert.deepEqual(icons(plan('یہ کافی ہے اور بس یہی ہوا۔').scenes[0]), []);
  assert.deepEqual(icons(plan('وہ کافی پیتا ہے۔').scenes[0]), ['coffee']);
});

test('a script in a language without a list gets no wrong pictures', () => {
  const scripts = [
    'Het was een mooie dag. De auto is niet van hem, maar van zijn vader.',
    'Il pane è sul tavolo. Non so perché lei non lo mangia.',
    'Bu ev çok eski ama biz onu seviyoruz. Her gün bir şey kırılıyor.',
    'To jest dom i ogród. Nie wiem, co on tam robi.',
  ];
  for (const script of scripts) {
    const board = plan(script);
    assert.equal(languageOf(script), 'other', script);
    assert.ok(
      board.scenes.every((scene) => !scene.props.length),
      script,
    );
  }
});

test('English stays English, also with foreign names and in short lines', () => {
  const scripts = [
    ...read('./sentences.json').map(({ text }) => text),
    ...SENTENCES.map(({ en }) => en),
    'Die hard fans win.',
    'The Los Angeles police sale.',
    'Leonardo da Vinci was born in a small town.',
    'Coffee. Pizza. Rockets!',
    'Hello.',
    '10 + 10 = 20',
    '',
  ];
  for (const script of scripts) assert.equal(languageOf(script), 'en', script);
});

test('other alphabets and mixed scripts', () => {
  assert.equal(languageOf('AI क्या है और यह iPhone में कैसे काम करता है?'), 'hi');
  assert.deepEqual(icons(plan('AI हमारे robot को चलाता है।').scenes[0]), ['robot']);
  // Marathi, Arabic, Persian and Russian share letters with a list, or have none. Only English words are found in them.
  for (const script of [
    'तो घरी आहे आणि झोपला आहे.',
    'ركض الكلب إلى البيت.',
    'سگ به خانه دوید.',
    'Собака побежала домой.',
  ])
    assert.equal(languageOf(script), 'en', script);
  assert.deepEqual(icons(plan('Это robot.').scenes[0]), ['robot']);
});

test('a picture comes in with its own word', () => {
  const [scene] = plan('«¡Mira!», dijo: el perro y la luna.').scenes;
  assert.deepEqual(
    scene.props.map(({ icon, word }) => [icon, word]),
    [
      ['dog', 3],
      ['moon', 6],
    ],
  );
});

test('letters that can be typed in two ways are the same word', () => {
  assert.deepEqual(icons(plan('Die Strasse ist nass und das Wasser ist kalt.').scenes[0]), ['building', 'droplets']);
  assert.deepEqual(picturesFor('चाँद'), picturesFor('चांद'));
  assert.deepEqual(picturesFor('कॉफ़ी'), ['coffee']);
  assert.deepEqual([...new Set(picturesFor('cafe\u0301'))], ['coffee']); // with the accent as a sign of its own
  assert.deepEqual(picturesFor('كتاب'), ['book']); // an Arabic keyboard
});

test('the English words can still read any script, as they did for older links and drafts', () => {
  const [scene] = plan('Die Sonne scheint.\nEs war warm.', { english: true }).scenes;
  assert.deepEqual([icons(scene), scene.actors[0].emotion], [[], 'sad']);
  assert.deepEqual(plan(STORY.en, { english: true }), plan(STORY.en));
});

test('the word lists have no mistakes that a program can find', async () => {
  for (const [language, file] of Object.entries(FILES)) {
    const { not, things, hints, moods, acts, places } = (await import(`../src/modules/plan/${file}-words.js`)).default;
    for (const name of Object.keys({ ...things, ...hints })) assert.ok(Object.hasOwn(vocabulary, name), name);
    for (const tables of [[things, hints], [moods], [acts], [places]]) {
      const all = [not, ...tables.flatMap((table) => Object.values(table))].flatMap((list) => list?.split(', ') ?? []);
      const twice = all.map(fold).filter((word, i, words) => words.indexOf(word) !== i);
      assert.deepEqual(twice, [], `${language}: every word has one meaning`);
      for (const word of all) assert.match(word, /^[\p{L}\p{M}]+( [\p{L}\p{M}]+){0,3}$/u, `${language}: ${word}`);
    }
  }
});
