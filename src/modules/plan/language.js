// Which language a script is in, so that its words are looked up in the right list. No AI and no network.
// languageOf  In: text   Out: 'en', 'es', 'fr', 'de', 'pt', 'hi', 'ur', or 'other' for a language that we have no list for.
//             A text in an alphabet without a list is 'en' too. Only words like AI can be found in it, and they are English
import * as english from './words.js';

const set = (words) => new Set(words.split(' '));
const ENGLISH = set(
  'the a an and or but of to in on at by for from with as is are was were be been am do does did don not no so if than then that this these those it its he she they we you i me my your his her him them their our us what who why how when where which there here can could will would should just about into out up down over after before because have has had all one more most very too also only o s t re ve ll d m',
);
// The small words that every text is full of, for the languages that have a list and share our alphabet.
export const COMMON = {
  es: set(
    'el la los las un una unos unas de del al que y en es son no se lo le les por con para su sus como más pero muy ya o cuando porque también fue era hay este esta esto ese esa yo tú él ella nosotros ellos mi tu te me nos si sin sobre entre hasta desde todo todos nada algo donde qué quién cómo está están ser tiene puede hace dos he ha han había sido eso esos estos estas aquí allí ahora entonces antes después nunca siempre mucho mucha muchos otra otro cada solo uno ni nuestro nuestra vez así',
  ),
  fr: set(
    'le la les un une des de du et est en que qu qui à au aux ne pas ce cette ces dans pour sur avec il elle ils elles on nous vous je tu se sa son ses leur leurs mon ma mes ton ta plus mais ou où donc si y a ont sont être avoir fait tout tous très par comme quand pourquoi parce était même aussi sans lui eux moi toi cela ça quel quelle bien peu encore toujours jamais avant après chaque autre autres entre vers chez sous deux fois peut faut veut va vont car alors ainsi puis',
  ),
  de: set(
    'der die das den dem des ein eine einen einem einer und ist sind war waren nicht ich du er sie es wir ihr mit auf für von zu zum zur im in am an auch sich dass als wie aber oder wenn so nur noch nach bei aus um über vor hat haben hatte wird werden kann mehr sehr was warum weil dein deine mein meine sein seine ihre man doch schon ihn ihm ihnen uns euch dir mir dich mich seinem seinen ihrem ihren diese dieser dieses jede jeder jedes alle alles immer nie wieder hier dort dann also etwas nichts ohne gegen durch bis seit viel viele ganz mal gibt muss will soll zwei wo wer welche',
  ),
  pt: set(
    'o a os as um uma uns umas de do da dos das em no na nos nas que e é são não se com por para pra como mais mas muito já ou quando porque também foi era há este esta isso isto ele ela eles elas eu você nós meu minha seu sua seus suas te me ao à até sem sobre entre tudo todos nada onde quem qual está estão ser tem pode faz dois foram sido tinha têm vai vão esse essa aqui ali agora então antes depois nunca sempre muita muitos outra outro cada só nem lhe nosso nossa vez assim pelo pela num numa deste desta',
  ),
};
// We have no lists for these yet. Knowing them keeps their scripts from being taken for English or for a neighbour.
const OTHERS = [
  // Italian
  'il lo la gli i le a o un uno una di del della dei delle da in con su per tra e è che chi non si ma se come più sono ha ho hai nel nella al alla mi ti ci anche questo questa quando perché cosa molto',
  // Dutch
  'de het een en van ik je hij zij ze we wij is was zijn dat die dit deze niet geen met voor op te aan uit om als maar ook dan nog naar bij er wat hoe waarom heeft hebben wordt kan mijn jouw',
  // Danish, Norwegian and Swedish
  'og och i på det den en et ett er är av til till for för med som ikke inte jeg jag du han hun hon vi de at att var har kan men om fra från når när hvorfor varför',
  // Turkish
  've bir bu şu o da de için ile gibi çok ama ne neden nasıl değil var yok olarak daha en her ben sen biz siz onlar mı mi mu ki sonra kadar',
  // Indonesian and Malay
  'yang dan di ke dari ini itu untuk dengan tidak adalah pada saya kamu dia mereka kita kami akan bisa ada juga sudah karena apa kenapa mengapa seperti lebih atau',
  // Polish
  'i w we z ze na do nie to jest się że jak o od po za dla ale czy co ten ta te tego są był była być ma mam już tylko dlaczego kiedy',
  // Czech and Slovak
  'a v ve na je se si že to s z ze do o i k za by jsem jsou jste byl byla som sú sme bol bola ako jako ale nebo alebo když keď pro pre který ktorý není nie jen len tak už',
  // Croatian, Bosnian, Serbian and Slovenian
  'i u je na da se za od su s sa kao koji koja što kako nije ne ili ali po iz bi biti ima samo sam si smo ste in v ki ni so pa tudi pri za ali',
  // Hungarian
  'a az és nem hogy is egy ez meg van volt ha de csak mint el ki már minden azt ezt én te ő mi miért nagyon lehet kell',
  // Finnish
  'ja on ei se että hän minä sinä he me te joka mutta kun niin myös tai ovat oli kuin jos vain mitä miksi tämä sen olla ole hyvin',
  // Catalan
  'i el la els les de del dels que és en un una per amb no es al als són aquest aquesta com més però si ha hi seva seu molt perquè quan també',
  // Lithuanian
  'ir yra kad į iš su tai ne kaip bet jis ji mes jūs aš tu ar už po nuo jo jos buvo gali labai',
  // Swahili
  'na ya wa kwa ni la za katika cha kuwa hii huu haya hiyo kama au si lakini sana kila mtu watu yake wake',
  // Romanian
  'și si în un o de la cu pe nu este sunt că ca din care mai ce pentru dar sau când cum eu tu el ea noi voi ei se am ai are fost',
  // Vietnamese
  'và là của có không một những các cho được với này đó trong khi thì mà người tôi bạn anh em nó đã sẽ đang rất tại sao',
  // Filipino
  'ang ng sa na ay mga at hindi ito ko mo siya kung para may ako ikaw kami tayo sila bakit paano dahil nang lang',
].map(set);

const isEnglish = (word) =>
  ENGLISH.has(word) || english.formsOf(word).some((form) => english.things.has(form) || english.hints.has(form));

export function languageOf(text) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const share = (script) => (text.match(script)?.length ?? 0) / letters;
  const words =
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}]+/gu) ?? [];
  // Marathi and Nepali share the letters of Hindi. These are among their most common words.
  if (share(/\p{Script=Devanagari}/gu) > 0.3)
    return /ळ/.test(text) || words.some((word) => /^(आहे|आहेत|आणि|छ|छन्|थियो|हुन्छ)$/.test(word)) ? 'en' : 'hi';
  // These letters are in almost every sentence in Urdu, and in none in Arabic or Persian.
  if (share(/\p{Script=Arabic}/gu) > 0.3) return /[ںےہٹڈڑ]/.test(text) ? 'ur' : 'en';
  if (share(/\p{Script=Latin}/gu) < 0.5) return 'en';

  const count = (known) => words.filter(known).length;
  let [language, most] = ['en', 0];
  for (const [name, common] of [...Object.entries(COMMON), ...OTHERS.map((common) => ['other', common])]) {
    const found = count((word) => common.has(word));
    if (found > most) [language, most] = [name, found];
  }
  // One word more is not enough, because foreign names and titles hold some. So a very short line in another language can
  // be missed, but English stays English. A letter like è makes it likely enough, and when the English list knows none of
  // the words, there is nothing to lose.
  const own = count(isEnglish);
  const clear = own && !words.some((word) => /[^a-z]/.test(word)) ? 2 : 0;
  return most >= own + clear ? language : 'en';
}
