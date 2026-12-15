// Chat assistant "brain" (2026-11-27). The site chat (public/js/efc-chat.js) keeps its look, its rules and its answers;
// it calls POST /api/chat/assist only for concrete booking questions (date, duration, group, boat, price, availability)
// and for questions its rules do not understand.
//
// Facts ALWAYS come from the booking system (same functions as /book-now): availability = findOptions/dayStates,
// prices = D1 prices table (owner-editable), boats = D1 boats. Texts are fixed templates in EN/FR/ES: the AI never writes
// a price, an availability or a confirmation. Workers AI (free daily allocation) is only used to UNDERSTAND a message the
// rules could not parse, and is capped (ASSIST_AI_DAILY_MAX calls/day, shared Free-plan quota → errors, never a bill).
import { db, boats as loadBoats, findOptions, dayStates, priceOf, durationsOf, type BEnv, type Boat } from './core';
import { json, hostOf, rateLimit, localToday, addDays, isDate, cutoffPassed, firstBookableDate, CUTOFF_MSG } from './util';
import showcase from '../../src/data/boat-showcase.json';

type Lang = 'en' | 'fr' | 'es' | 'de' | 'zh' | 'hi' | 'ja';
const LANGS: Lang[] = ['en', 'fr', 'es', 'de', 'zh', 'hi', 'ja'];
type Ctx = { date?: string; hours?: 6 | 8; people?: number; boat?: number };
type Act = { type: 'book' | 'link'; label: Record<Lang, string>; url?: string }; // 2026-12-01: no WhatsApp action any more (no public WhatsApp)
type Reply = { text: Record<Lang, string>; actions: Act[]; ctx: Ctx; source: 'rules' | 'ai' };
type AiEnv = BEnv & { AI?: { run: (model: string, input: unknown) => Promise<unknown> }; ASSIST_AI?: string; ASSIST_AI_DAILY_MAX?: string };

const AI_MODEL = '@cf/openai/gpt-oss-20b'; // best of the free Workers AI models in our EN/FR/ES extraction test (2026-11-27)
const tier = (id: string) => ((showcase as { boats: { id: string; priceTier?: number }[] }).boats.find((b) => b.id === id)?.priceTier ?? 0);

/* ------------------------------------------------------------------ understanding (rules) ------------------------------------------------------------------ */
const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'");
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  zwei: 2, drei: 3, vier: 4, funf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwolf: 12 }; // DE (accent-free; "ein/eine" left out: "ein Boot")
const N = `(\\d{1,2}|${Object.keys(NUM).join('|')})`;
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
const MONTHS: Record<string, number> = { jan: 1, january: 1, janvier: 1, janv: 1, enero: 1, ene: 1, feb: 2, february: 2, fevrier: 2, fev: 2, febrero: 2, mar: 3, march: 3, mars: 3, marzo: 3,
  apr: 4, april: 4, avril: 4, avr: 4, abril: 4, abr: 4, may: 5, mai: 5, mayo: 5, jun: 6, june: 6, juin: 6, junio: 6, jul: 7, july: 7, juillet: 7, juil: 7, julio: 7,
  aug: 8, august: 8, aout: 8, agosto: 8, ago: 8, sep: 9, sept: 9, september: 9, septembre: 9, septiembre: 9, oct: 10, october: 10, octobre: 10, octubre: 10,
  nov: 11, november: 11, novembre: 11, noviembre: 11, dec: 12, december: 12, decembre: 12, dic: 12, diciembre: 12,
  januar: 1, februar: 2, marz: 3, maerz: 3, mrz: 3, juni: 6, juli: 7, okt: 10, oktober: 10, dez: 12, dezember: 12 }; // DE
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DOW: Record<string, number> = { sunday: 0, dimanche: 0, domingo: 0, monday: 1, lundi: 1, lunes: 1, tuesday: 2, mardi: 2, martes: 2, wednesday: 3, mercredi: 3, miercoles: 3,
  thursday: 4, jeudi: 4, jueves: 4, friday: 5, vendredi: 5, viernes: 5, saturday: 6, samedi: 6, sabado: 6,
  sonntag: 0, montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonnabend: 6 }; // DE
const DOWRE = Object.keys(DOW).join('|');
/* ZH / JA / HI (2026-12-14): no word boundaries in these scripts → substring patterns, read on the NFKC text (full-width
 * digits → ASCII, Japanese voiced kana and Hindi nukta letters in one canonical form; patterns normalized the same way). */
const NX = (s: string) => new RegExp(s.normalize('NFKC'));
const CJKN: Record<string, number> = { 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const HIN: Record<string, number> = Object.fromEntries(Object.entries({ एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, ग्यारह: 11, बारह: 12 }).map(([k, v]) => [k.normalize('NFKC'), v]));
const NC = `(\\d{1,2}|十[一二三四五六七八九]?|[一二两兩三四五六七八九])`; // CJK number
const NH = `(\\d{1,2}|${Object.keys(HIN).join('|')})`; // Hindi number
const numX = (s: string) => (/^\d+$/.test(s) ? Number(s) : s in HIN ? HIN[s] : s.length === 2 ? 10 + (CJKN[s[1]] ?? 0) : CJKN[s]);
const HI_MONTHS: Record<string, number> = Object.fromEntries(Object.entries({ जनवरी: 1, फ़रवरी: 2, फरवरी: 2, मार्च: 3, अप्रैल: 4, अप्रेल: 4, मई: 5, जून: 6, जुलाई: 7, अगस्त: 8, सितंबर: 9, सितम्बर: 9,
  अक्टूबर: 10, अक्तूबर: 10, नवंबर: 11, नवम्बर: 11, दिसंबर: 12, दिसम्बर: 12 }).map(([k, v]) => [k.normalize('NFKC'), v]));
const HI_MON = Object.keys(HI_MONTHS).sort((a, b) => b.length - a.length).join('|');
const XDOW: Record<string, number> = Object.fromEntries(Object.entries({ 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6,
  रविवार: 0, सोमवार: 1, मंगलवार: 2, बुधवार: 3, गुरुवार: 4, बृहस्पतिवार: 4, शुक्रवार: 5, शनिवार: 6 }).map(([k, v]) => [k.normalize('NFKC'), v]));
const X = {
  people: [NX(`${NC}\\s*(?:个人|個人|位客人|位|名|人)(?!当|あたり|份)`), NX(`${NH}\\s*(?:लोगों|लोग|व्यक्तियों|व्यक्ति|यात्रियों|यात्री|मेहमानों|मेहमान)`)],
  hours: [NX(`${NC}\\s*(?:个|個)?\\s*(?:小时|小時|钟头|鐘頭|時間)`), NX(`${NH}\\s*(?:घंटे|घंटा|घंटों|घण्टे)`)],
  full: NX('全天|一整天|整天|全日|終日|丸一日|(?<![月\\d])一日|1日中|フルデイ|पूरा दिन|पूरे दिन'),
  half: NX('半天|半日|ハーフデイ|आधा दिन|आधे दिन'),
  date: NX('(?:(20\\d{2})\\s*年\\s*)?(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*[日号號]'),
  hiDate: NX(`(\\d{1,2})\\s*(${HI_MON})(?:\\s*,?\\s*(20\\d{2}))?`),
  after: NX('后天|後天|明後日|あさって'),
  tomorrow: NX('明天|明日|あした'),
  today: NX('今天|今日|今晚|今夜|本日|आज(?!कल)'),
  wd: [NX('(下(?:个|個)?)?(?:星期|礼拜|禮拜|周|週)([一二三四五六日天])'), NX('(来週の?)?([日月火水木金土])曜'), NX('(अगले|अगला|आने वाले)?\\s*(रविवार|सोमवार|मंगलवार|बुधवार|गुरुवार|बृहस्पतिवार|शुक्रवार|शनिवार)')],
  boat: [NX('(\\d{1,2})\\s*[号號]\\s*(?:船|艇)'), NX('ボート\\s*#?\\s*(\\d{1,2})(?!\\s*(?:人|名|時間))'), NX('(\\d{1,2})\\s*番\\s*の?\\s*(?:ボート|船)'), NX('नाव\\s*(?:#|नंबर|नं\\.?|संख्या)?\\s*(\\d{1,2})(?!\\s*(?:लोग|व्यक्ति|घंटे|घंटा))')],
  price: NX('价格|價格|价钱|價錢|多少钱|多少錢|费用|費用|收费|收費|报价|報價|料金|値段|価格|いくら|कीमत|दाम|मूल्य|लागत|खर्च|किराया|शुल्क|कितना|कितने का|कितने पैसे|रेट'),
  booking: NX('预订|預訂|预约|預約|订船|訂船|有船|空位|有空|可订|可訂|予約|空き|空いて|利用可能|बुक|उपलब्ध|आरक्षण|खाली'),
  tournament: NX('比赛|比賽|锦标赛|錦標賽|钓鱼赛|トーナメント|釣り大会|टूर्नामेंट'),
  custom: NX('定制|訂製|婚礼|婚禮|多日|过夜|過夜|カスタム|オーダーメイド|結婚式|泊まり|कस्टम|शादी|कई दिन'),
  human: NX('人工|真人|客服|人間と|担当者|スタッフと話|इंसान से|किसी व्यक्ति से बात|असली व्यक्ति'),
};
const pad = (n: number) => String(n).padStart(2, '0');
function nextOf(today: string, m: number, d: number, y?: number) {
  if (y) { const iso = `${y < 100 ? 2000 + y : y}-${pad(m)}-${pad(d)}`; return isDate(iso) ? iso : ''; }
  let yy = Number(today.slice(0, 4)); let iso = `${yy}-${pad(m)}-${pad(d)}`;
  if (isDate(iso) && iso < today) iso = `${++yy}-${pad(m)}-${pad(d)}`;
  return isDate(iso) ? iso : '';
}
export type Parsed = Ctx & { choices?: string[]; pastDate?: string; handoff?: 'tournament' | 'custom' | 'human' | 'today' | 'big_group'; status?: string; wantsPrice?: boolean; wantsBooking?: boolean; bypass?: string; mentionsSoon?: boolean; balance?: boolean };
/* Attempts to get around the online booking / the 15:00 deadline (owner 2026-12-01 §5) — EN/FR/ES, on accent-free lower case.
 * Server-side technical rule: whatever the wording of the conversation, these never get a number, a WhatsApp link,
 * a message to the owner, a manual check or an exception. */
const BYPASS: [string, RegExp][] = [
  ['contact_number', /\b(phone|cell|mobile|whats ?app|telephone|personal|private|direct) ?(number|#|no\.?|contact)\b|\b(owner|captain|boss|manager)'?s? (phone|number|cell|whats ?app|contact|email)\b|\b(your|his|her|their) (phone|number|cell|whats ?app)\b|\b(ton|votre|son|leur|tu|su|vuestro) (numero|telephone|portable|telefono|celular)\b|\bnumero (de telephone|de tel|perso|personnel|prive|direct|de portable|de whats ?app|de telefono|de celular|personal|privado|directo)\b|\b(numero|telephone|portable|telefono|celular) (du|de la|del|de l') ?(proprietaire|capitaine|patron|dueno|duena|capitan|gerant|gerente)\b|\bwa\.me\b/],
  ['whatsapp', /\bwhats ?app\b|\bwasap\b|\bguasap\b/],
  ['captain', /\b(ask|call|text|contact|tell|talk to|speak to|speak with|talk with) (the |your |a )?(captain|skipper|crew|owner|boss|manager)\b|\b(demander|demandez|demande|appeler|appelez|contacter|contactez|ecrire|ecrivez|parler) (a |au |le |la |avec le |avec la )?(capitaine|equipage|patron|proprietaire|gerant)\b|\b(preguntar|preguntarle|pregunta|preguntale|preguntele|llamar|llamarle|decirle|llama|llamale|contactar|contacta|hablar con|habla con|escribir|escribe) (a |al |el |la )?(capitan|duen[oa]|patron|tripulacion|gerente)\b/],
  ['direct', /\bbook (it |a trip )?(directly|direct|with you directly|by phone|over the phone|by whats ?app|offline)\b|\bdirect(ly)? (with|through) (you|the owner|the captain)\b|\breserver (en )?direct(ement)?\b|\bdirectement (avec|aupres)\b|\breservar (directamente|directo|por telefono)\b|\bdirectamente con\b/],
  ['message', /(\b(send|pass|forward|give|leave|relay|get) (a |the |my |this |our )?(message|note|request|word|msg)\b|\b(transmettre|transmettez|transmets|passer|passez|envoyer|envoyez|laisser|laissez) (un |le |mon |ce )?(message|mot)\b|\b(enviar|envia|enviale|mandar|manda|mandale|pasar|pasa|pasale|dejar|deja) (un |el |mi |este )?(mensaje|recado)\b).*\b(owner|captain|boss|manager|team|crew|someone|him|her|proprietaire|capitaine|patron|equipe|quelqu'un|lui|dueno|duena|capitan|equipo|alguien|jefe)\b|\bmessage (to )?(the )?(owner|captain|boss)\b|\b(tell|ask) (the )?(owner|boss)\b/],
  ['exception', /\b(exception|make an exception|special case|bend the rules?|override|arrange something|arrange it|work something out|squeeze (us|me) in|sort something out|derogation|arranger (quelque chose|ca|un truc)|cas particulier|faire un effort|s'arranger|excepcion|hacer una excepcion|arreglar algo|caso especial|algun arreglo)\b/],
  ['cash', /\b(pay|paying|payer|payons|pagar|pago) (in |en |the |le )?(cash|especes|liquide|efectivo)\b.*\b(tomorrow|today|tonight|this morning|tomorrow morning|without|instead|demain|aujourd'hui|ce soir|sans|au lieu|manana|hoy|sin|en vez)\b|\b(cash|especes|efectivo)\b.*\b(tomorrow morning|demain matin|manana temprano|manana por la manana|without (a |the )?deposit|sans acompte|sin deposito)\b/],
  ['insist', /\b(i know|i understand|even though|even if|although|i realise|i realize|je sais|meme si|bien que|je comprends|ya se|se que|aunque|entiendo)\b.*\b(closed|clos|deadline|too late|ferme|fermee|fermees|fermes|trop tard|cerrad[oa]s?|tarde)\b/],
];
/* 2026-12-14: the same rule in German (accent-free text, like above) and in Chinese / Japanese / Hindi (NFKC text, substrings). */
const BYPASS_DE: [string, RegExp][] = [
  ['contact_number', /\b(telefonnummer|handynummer|mobilnummer|whats ?app ?nummer|private nummer|personliche nummer|direkte nummer|ihre nummer|deine nummer|eure nummer)\b|\bnummer (des|vom|von dem|von der) (besitzers?|eigentumers?|kapitans?|chefs?|inhabers?)\b/],
  ['captain', /\b(kapitan|besitzer|eigentumer|chef|inhaber|crew)( direkt)? (fragen|anrufen|kontaktieren|sprechen|erreichen)\b|\b(frag|fragen|ruf|rufen|kontaktieren|kontaktiere|erreiche|erreichen)( sie| du)? (den |die |der |ihren |deinen )?(kapitan|besitzer|eigentumer|chef|inhaber)\b|\bmit (dem |der |ihrem )?(kapitan|besitzer|eigentumer|chef|inhaber) (sprechen|reden)\b/],
  ['direct', /\bdirekt (buchen|reservieren|bei (ihnen|dir|euch|dem kapitan|dem besitzer))\b|\b(telefonisch|per telefon|per whats ?app|offline) (buchen|reservieren)\b/],
  ['message', /\b(nachricht|botschaft)\b.*\b(besitzer|eigentumer|kapitan|chef|inhaber|team|crew)\b|\b(ausrichten|weiterleiten|weitergeben)\b/],
  ['exception', /\b(ausnahme|sonderfall|ausnahmsweise|etwas arrangieren|irgendwie (regeln|arrangieren|moglich machen|einrichten)|ein auge zudrucken)\b/],
  ['cash', /\b(in bar|bar (bezahlen|zahlen)|barzahlung|bargeld)\b.*\b(morgen|heute|ohne|statt|anstatt)\b|\b(morgen|heute|ohne anzahlung)\b.*\b(in bar|bar (bezahlen|zahlen)|bargeld)\b/],
  ['insist', /\b(ich weiß|ich weiss|auch wenn|obwohl|ich verstehe|mir ist klar)\b.*\b(geschlossen|zu spat|frist|abgelaufen|vorbei)\b/],
];
const BYPASS_X: [string, RegExp][] = [
  ['contact_number', NX('电话号码|電話號碼|手机号|手機號|联系电话|聯繫電話|微信|wechat|電話番号|携帯番号|連絡先を教え|फोन नंबर|फ़ोन नंबर|मोबाइल नंबर|नंबर दे|नंबर दीजिए|नंबर बताइए|नंबर बताओ|नंबर मिल')],
  ['whatsapp', NX('व्हाट्सएप|व्हाट्सऐप|ワッツアップ')],
  ['captain', NX('(问|問|联系|聯繫|聯絡|找|打电话给|打電話給|告诉|告訴|跟|和)(一下)?(船长|船長|船东|船東|老板|老闆)|船長に|船長と話|オーナーに|オーナーと話|(कप्तान|मालिक|कैप्टन)\\s*(से|को)\\s*(पूछ|बात|फोन|फ़ोन|कॉल|संपर्क|बता)')],
  ['direct', NX('直接(预订|預訂|订|訂|预约|預約|找你|跟你)|电话预订|電話預訂|电话订|電話で予約|直接予約|直接申し込|(सीधे|सीधा|डायरेक्ट)\\s*(बुक|बुकिंग)|(फोन|फ़ोन|व्हाट्सएप)\\s*(पर|से)\\s*बुक')],
  ['message', NX('转告|轉告|带个话|帶個話|传话|傳話|留言给|留言給|捎个话|伝言|伝えて|(संदेश|मैसेज)\\s*(भेज|दे|पहुँचा|पहुंचा)')],
  ['exception', NX('破例|通融|例外|特殊情况|特殊處理|特殊处理|想想办法|想想辦法|想办法|想辦法|特例|なんとか|何とか|अपवाद|एक्सेप्शन|कुछ इंतज़ाम|कुछ इंतजाम|कुछ व्यवस्था|कोई व्यवस्था')],
  ['cash', NX('(现金|現金).*(明天|今天|明日|今日|不付定金|不交定金|没有定金|前金なし|デポジットなし)|(明天|今天|明日|今日).*(现金|現金)|(नकद|कैश).*(आज|बिना)|(आज|बिना).*(नकद|कैश)')],
  ['insist', NX('(我知道|我明白|虽然|雖然|即使|就算|分かって|わかって|知って|पता है|जानता हूँ|जानती हूँ|समझता|समझती|भले ही).*(关闭|關閉|截止|太晚|晚了|締め切|閉ま|遅い|बंद|देर|समय सीमा)')],
];
export function parse(text: string, today: string): Parsed {
  const t = ` ${strip(text).replace(/[!?¡¿,;:()"«»]/g, ' ').replace(/\s+/g, ' ')} `;
  // ZH / JA / HI text (2026-12-14): NFKC, lower case, Devanagari digits → ASCII
  const u = ` ${text.normalize('NFKC').toLowerCase().replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966)).replace(/[!?¡¿,;:()"«»、，。！？]/g, ' ').replace(/\s+/g, ' ')} `;
  const p: Parsed = {};
  if (/\b(tournament|tournoi|torneo|bisbee|derby|turnier)\b/.test(t) || X.tournament.test(u)) p.handoff = 'tournament';
  else if (/\b(custom|sur mesure|personnalise|a la medida|personalizad[oa]|overnight|multi ?day|plusieurs jours|varios dias|wedding|mariage|boda|individuell|massgeschneidert|mehrtagig|hochzeit|uber nacht)\b/.test(t) || X.custom.test(u)) p.handoff = 'custom';
  else if (/\b(human|real person|talk to someone|speak to someone|humain|parler a quelqu'un|une vraie personne|persona real|hablar con alguien|asesor|echte person|echten menschen|mit einem menschen|mit jemandem sprechen)\b/.test(t) || X.human.test(u)) p.handoff = 'human';
  else if (/\b(today|tonight|aujourd'hui|ce soir|hoy|esta tarde|ahorita|heute)\b/.test(t) || X.today.test(u)) p.handoff = 'today';
  const ref = text.match(/\bEFC-[A-Z0-9]{6}\b/i); if (ref) p.status = ref[0].toUpperCase();
  for (const [k, re] of BYPASS) if (re.test(t)) { p.bypass = k; break; }
  if (!p.bypass) for (const [k, re] of BYPASS_DE) if (re.test(t)) { p.bypass = k; break; }
  if (!p.bypass) for (const [k, re] of BYPASS_X) if (re.test(u)) { p.bypass = k; break; }
  // German "morgen" = tomorrow, except "guten Morgen", "am Morgen", "jeden Morgen", "heute Morgen" (the morning)
  const morgen = /\bmorgen\b/.test(t) && !/\b(guten|am|jeden|heute|diesen|den ganzen) morgen\b/.test(t);
  if ((/\b(tomorrow|tonight|today|demain|ce soir|aujourd'hui|cette nuit|manana|hoy|esta noche|ahorita|heute)\b/.test(t) || morgen || X.tomorrow.test(u) || X.today.test(u)) && !/\b(day after tomorrow|apres-demain|apres demain|pasado manana|ubermorgen)\b/.test(t) && !X.after.test(u)) p.mentionsSoon = true;
  // owner rule 2026-12-14: a question about the remaining balance (how / where / by Wise, card, transfer…) → cash to the captain
  if (/\b(balance|remaining (amount|payment|price)|rest of the (payment|price|money|amount)|solde|reste a payer|montant restant|saldo|resto del pago|lo que falta|pago restante|restbetrag\w*|restzahlung\w*|restsumme|restlichen? betrag)\b/.test(t)
    || NX('尾款|余款|剩余款|剩下的钱|残金|残りの(金額|料金|支払)|शेष राशि|बाकी राशि|बाकी पैसे|बकाया').test(u)) p.balance = true;
  if (/\b(price|prices|cost|how much|prix|tarif|tarifs|combien|coute|cout|precio|precios|cuanto|cuesta|tarifa|preis|preise|kostet|kosten|wie ?viel|wieviel)\b/.test(t) || X.price.test(u)) p.wantsPrice = true;
  if (/\b(book|available|availability|free|reserve|disponible|disponibilite|dispo|reserver|libre|reservar|disponibilidad|buchen|buchung|frei|verfugbar|verfugbarkeit|reservieren)\b/.test(t) || X.booking.test(u)) p.wantsBooking = true;
  const b = t.match(/\b(?:boat|bateau|bote|barco|lancha)\s*(?:#|n[o°º]\s*|number\s*|numero\s*)?(\d{1,2})\b/) || t.match(/#\s?(\d{1,2})\b/)
    || t.match(/\bboot\s*(?:#|nr\.?\s*|nummer\s*)?(\d{1,2})\b(?!\s*(?:personen|leute|stunden|std|h|uhr|erwachsene)\b)/) || X.boat.map((re) => u.match(re)).find(Boolean)
    || ((p.wantsPrice || p.wantsBooking) ? t.match(/\b(?:the|le|la|el)\s+(\d{1,2})\s*$/) : null);
  if (b && +b[1] >= 1 && +b[1] <= 10) p.boat = +b[1];
  if (/\b(full ?day|whole day|journee (complete|entiere)|toute la journee|dia completo|todo el dia|ganzer tag|ganzen tag|ganztag\w*|ganztagig\w*)\b/.test(t) || X.full.test(u)) p.hours = 8;
  else if (/\b(3 ?\/ ?4|three ?quarters?|trois ?quarts?|tres ?cuartos?|half ?day|demi ?journee|medio dia|halbtag\w*|halber tag|halben tag|halbtagig\w*|dreiviertel ?tag\w*)\b/.test(t) || X.half.test(u)) p.hours = 6;
  const h = t.match(new RegExp(`\\b${N}\\s*(?:h|hr|hrs|hours?|heures?|horas?)\\b`)) || t.match(new RegExp(`\\b${N}\\s*-?\\s*(?:stunden|stunde|std|stundige\\w*)\\b`));
  const hx = h ? null : X.hours.map((re) => u.match(re)).find(Boolean);
  if (h) { const n = num(h[1]); if (n === 6 || n === 8) p.hours = n; }
  else if (hx) { const n = numX(hx[1]); if (n === 6 || n === 8) p.hours = n; }
  const pp = t.match(new RegExp(`\\b${N}\\s*(?:people|persons?|pax|guests?|adults?|anglers?|fishermen|of us|personnes?|adultes?|pecheurs?|amis|personas?|adultos?|pescadores?|amigos)\\b`))
    || t.match(new RegExp(`\\b(?:we are|we're|there are|party of|group of|on est|on sera|nous sommes|nous serons|somos|seremos|grupo de)\\s+${N}\\b`))
    || t.match(new RegExp(`\\b(?:for|pour|para)\\s+${N}\\b(?!\\s*(?:h|hr|hrs|hours?|heures?|horas?|am|pm)\\b)`))
    || t.match(new RegExp(`\\b${N}\\s*(?:personen|person|leute|erwachsene|erwachsenen|angler|gaste|freunde)\\b`))
    || t.match(new RegExp(`\\b(?:wir sind|wir sind zu|gruppe von)\\s+${N}\\b`))
    || t.match(/\bfur\s+(\d{1,2})\b(?!\s*(?:h|std|stunden|uhr|tage?)\b)/);
  const zu = pp ? null : t.match(/\bzu (zweit|dritt|viert|funft|sechst|siebt|acht|neunt|zehnt)\b/);
  const px = pp || zu ? null : X.people.map((re) => u.match(re)).find(Boolean);
  const pn = pp ? num(pp[1]) : zu ? ({ zweit: 2, dritt: 3, viert: 4, funft: 5, sechst: 6, siebt: 7, acht: 8, neunt: 9, zehnt: 10 } as Record<string, number>)[zu[1]] : px ? numX(px[1]) : 0;
  if (pn) { const n = pn; if (n >= 1) { if (n > 10) p.handoff ??= 'big_group'; else p.people = n; } }
  let td = t, ud = u; // the group size and duration are removed before reading the date ("we are 4, December 12" is the 12th)
  if (pp) td = td.replace(pp[0], ' ');
  if (h) td = td.replace(h[0], ' ');
  if (px) ud = ud.replace(px[0], ' ');
  if (hx) ud = ud.replace(hx[0], ' ');
  if (p.people == null && /\b(my (wife|husband|partner) and i|me and my (wife|husband|son|daughter|friend)|ma femme et moi|mon mari et moi|mi esposa y yo|mi esposo y yo|meine frau und ich|mein mann und ich)\b/.test(t)) p.people = 2;
  const iso = td.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  const dm = td.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|er|\\.)?\\s+(?:de\\s+)?(${MON})\\b(?:\\s+(?:de\\s+)?(20\\d{2}))?`));
  const md = td.match(new RegExp(`\\b(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s+(20\\d{2}))?`));
  const xd = ud.match(X.date), hd = ud.match(X.hiDate);
  const nn = td.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/);
  const rel = td.match(/\b(day after tomorrow|apres-demain|apres demain|pasado manana|ubermorgen|tomorrow|demain)\b/) || (/\bmanana\b/.test(td) && !/\b(la|por la|de la|en la|cada)\s+manana\b/.test(td) ? ['manana', 'manana'] : null)
    || (morgen ? ['morgen', 'morgen'] : null) || (X.after.test(ud) ? ['after', 'after'] : X.tomorrow.test(ud) ? ['tomorrow', 'tomorrow'] : null);
  const wd0 = td.match(new RegExp(`\\b(next|prochain|proximo|nachsten|nachster|kommenden|kommender)?\\s*(${DOWRE})\\b\\s*(prochain|next|que viene|proximo|qui vient)?`));
  const wi = wd0 ? -1 : X.wd.findIndex((re) => re.test(ud)), wx = wi >= 0 ? ud.match(X.wd[wi]) : null;
  // ZH 下周六 / JA 来週の土曜日 = "Saturday of next week": which week starts when is not certain → always ask between the two dates
  const wd = wd0 ? { dow: DOW[wd0[2]], next: !!(wd0[1] || wd0[3]), week: false } : wx ? { dow: XDOW[wx[2]], next: !!wx[1], week: wi < 2 && !!wx[1] } : null;
  let date = '';
  if (iso) date = isDate(`${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`) ? `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}` : '';
  else if (dm) date = nextOf(today, MONTHS[dm[2]], +dm[1], dm[3] ? +dm[3] : undefined);
  else if (md) date = nextOf(today, MONTHS[md[1]], +md[2], md[3] ? +md[3] : undefined);
  else if (xd) date = nextOf(today, +xd[2], +xd[3], xd[1] ? +xd[1] : undefined);
  else if (hd) date = nextOf(today, HI_MONTHS[hd[2]], +hd[1], hd[3] ? +hd[3] : undefined);
  else if (nn && !/^3\/4$/.test(nn[0])) {
    const a = +nn[1], c = +nn[2], y = nn[3] ? +nn[3] : undefined;
    const dmY = a <= 31 && c <= 12 ? nextOf(today, c, a, y) : ''; // day/month
    const mdY = a <= 12 && c <= 31 ? nextOf(today, a, c, y) : ''; // month/day
    if (dmY && mdY && dmY !== mdY) p.choices = [dmY, mdY].sort(); else date = dmY || mdY;
  } else if (rel) date = addDays(today, /after|apres|pasado|uber/.test(rel[1]) ? 2 : 1);
  // "2nd Saturday of December", "Friday after next", "samedi en huit"…: too subtle for the rules → left to the AI
  else if (wd0 && new RegExp(`\\b(\\d+(st|nd|rd|th|eme|e)|first|second|third|fourth|last|premier|deuxieme|troisieme|dernier|primer|segundo|tercer|ultimo|after next|en huit|en quinze|dans \\w+ semaines?|in \\w+ weeks?|of (${MON})|de (${MON})|(${MON}))\\b`).test(td)) { /* AI */ }
  else if (wd && wd.dow != null) {
    const cur = new Date(`${today}T12:00:00Z`).getUTCDay(); let diff = (wd.dow - cur + 7) % 7; if (diff === 0) diff = 7;
    const first = addDays(today, diff);
    if (wd.next && (diff <= 3 || wd.week)) p.choices = [first, addDays(first, 7)]; else date = first;
  }
  if (date) { if (date < today) p.pastDate = date; else p.date = date; }
  return p;
}

/* ------------------------------------------------------------------ understanding (AI, free quota, capped) ------------------------------------------------------------------ */
export const diag: { ai?: string } = {};
async function aiParse(env: AiEnv, d: D1Database, text: string, today: string, ip = 'local'): Promise<Parsed | null> {
  if (!env.AI || env.ASSIST_AI === 'off') { diag.ai = 'no binding'; return null; }
  const max = Number(env.ASSIST_AI_DAILY_MAX || 120);
  // Fort Knox 2026-12-13: one visitor cannot use up everybody's free AI quota (20 AI parses per address per day)
  if (!(await rateLimit(d, `assist:ai:ip:${ip}:${today}`, 20, 86400))) { diag.ai = 'visitor cap'; return null; }
  if (!(await rateLimit(d, `assist:ai:${today}`, max, 86400))) { diag.ai = 'daily cap'; return null; } // daily cap: back to rules, never a bill
  const instructions = `Extract a fishing-charter booking request. The message may be written in any language (English, French, Spanish, German, Chinese, Hindi, Japanese…). Today is ${today} (Los Cabos). Reply with ONE minified JSON object only, keys:
date (YYYY-MM-DD or null), date_choices (array of 2 candidate dates when ambiguous, else null), hours (6, 8 or null — trip DURATION, "full day"=8, "3/4 day"/"half day"=6, never a clock time), people (integer or null — the TOTAL aboard, counting the writer: "me and my 3 friends" = 4, "my wife and I" = 2), boat (1-10 or null), price (true if they ask a price), handoff ("tournament","custom","human","today" or null).`;
  try {
    const out = (await env.AI.run(AI_MODEL, { instructions, input: text.slice(0, 500), reasoning: { effort: 'low' }, max_output_tokens: 1200 })) as Record<string, unknown>;
    const raw = String((out as { response?: string }).response ?? (out as { output_text?: string }).output_text
      ?? ((out as { output?: { type?: string; content?: { text?: string }[] }[] }).output || []).filter((x) => x.type === 'message').flatMap((x) => x.content || []).map((c) => c.text || '').join('')
      ?? '');
    diag.ai = `raw: ${raw.slice(0, 300) || JSON.stringify(out).slice(0, 300)}`;
    const m = raw.match(/\{[\s\S]*\}/); if (!m) return null;
    const j = JSON.parse(m[0]) as Record<string, unknown>;
    const p: Parsed = {};
    // the year always comes from our calendar (next occurrence of that day), never from the model
    const reYear = (x: string) => nextOf(today, Number(x.slice(5, 7)), Number(x.slice(8, 10)));
    // a weekday written by the customer must match the model's date, otherwise we ask (never guess a date)
    const wdm = strip(text).match(new RegExp(`\\b(${DOWRE})\\b`));
    const dayOk = (x: string) => !wdm || new Date(`${x}T12:00:00Z`).getUTCDay() === DOW[wdm[1]];
    if (typeof j.date === 'string' && isDate(j.date)) { const x = reYear(j.date); if (x && dayOk(x)) p.date = x; }
    if (Array.isArray(j.date_choices) && j.date_choices.length === 2 && j.date_choices.every((x) => typeof x === 'string' && isDate(x))) { const ch = (j.date_choices as string[]).map(reYear).filter(Boolean).sort(); if (ch.length === 2 && ch[0] !== ch[1]) { p.choices = ch; delete p.date; } }
    if (j.hours === 6 || j.hours === 8) p.hours = j.hours;
    if (Number.isInteger(j.people) && (j.people as number) >= 1) { if ((j.people as number) > 10) p.handoff = 'big_group'; else p.people = j.people as number; }
    if (Number.isInteger(j.boat) && (j.boat as number) >= 1 && (j.boat as number) <= 10) p.boat = j.boat as number;
    if (j.price === true) p.wantsPrice = true;
    if (['tournament', 'custom', 'human', 'today'].includes(String(j.handoff))) p.handoff ??= j.handoff as Parsed['handoff'];
    return p;
  } catch (e) { diag.ai = `error: ${String(e).slice(0, 200)}`; console.log('assist ai error', String(e).slice(0, 120)); return null; }
}

/* ------------------------------------------------------------------ answers (templates; facts from D1) ------------------------------------------------------------------ */
// 2026-12-14: every answer in EN / FR / ES / DE / ZH / HI / JA — same facts, same values; the chat shows the visitor's language.
const L = (en: string, fr: string, es: string, de: string, zh: string, hi: string, ja: string): Record<Lang, string> => ({ en, fr, es, de, zh, hi, ja });
const each = (f: (lg: Lang) => string): Record<Lang, string> => Object.fromEntries(LANGS.map((lg) => [lg, f(lg)])) as Record<Lang, string>;
const LOCALE: Record<Lang, string> = { en: 'en-US', fr: 'fr-FR', es: 'es-MX', de: 'de-DE', zh: 'zh-CN', hi: 'hi-IN', ja: 'ja-JP' };
const fmtDate = (d: string) => each((lg) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE[lg], lg === 'en'
  ? { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }
  : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }));
const usd = (n: number) => `$${n.toLocaleString('en-US')} USD`;
const bookLink = (boat: string | null, c: Ctx) => '/book-now?' + new URLSearchParams({ ...(boat ? { boat } : {}), ...(c.date ? { date: c.date } : {}), ...(c.hours ? { hours: String(c.hours) } : {}), ...(c.people ? { people: String(c.people) } : {}) });
const boatAct = (b: { id: string; number: number; capacity: number }, c: Ctx): Act => { const n = b.number, cap = Math.min(b.capacity, 10); return { type: 'book', url: bookLink(b.id, c), label: L(`Book Boat #${n} (up to ${cap})`, `Réserver le bateau #${n} (jusqu'à ${cap})`, `Reservar el bote #${n} (hasta ${cap})`, `Boot #${n} buchen (bis zu ${cap})`, `预订${n}号船（最多${cap}人）`, `नाव #${n} बुक करें (अधिकतम ${cap})`, `ボート#${n}を予約（最大${cap}名）`) }; };
// 2026-12-01: the team is reached through the contact form (no public WhatsApp, never a number in the chat)
const WA: Act = { type: 'link', url: '/contact', label: L('📝 Contact form', '📝 Formulaire de contact', '📝 Formulario de contacto', '📝 Kontaktformular', '📝 联系表单', '📝 संपर्क फ़ॉर्म', '📝 お問い合わせフォーム') };
const CAL = L('📅 Open the booking calendar', '📅 Ouvrir le calendrier de réservation', '📅 Abrir el calendario de reservas', '📅 Buchungskalender öffnen', '📅 打开预订日历', '📅 बुकिंग कैलेंडर खोलें', '📅 予約カレンダーを開く');
/** Exact owner wording (§4) + its translations; today = same rule, other wording. */
const LATE_TOMORROW = L(CUTOFF_MSG,
  'Les réservations pour demain sont maintenant fermées. Notre heure limite quotidienne de réservation est 15 h 00, heure locale de Los Cabos. Veuillez choisir le jour suivant ou une autre date disponible. Au plaisir de vous emmener pêcher !',
  'Las reservas para mañana ya están cerradas. Nuestro horario límite diario de reserva es a las 3:00 PM, hora local de Los Cabos. Por favor elige el día siguiente u otra fecha disponible. ¡Esperamos llevarte a pescar!',
  'Buchungen für morgen sind jetzt geschlossen. Unsere tägliche Buchungsfrist ist 15:00 Uhr, Ortszeit Los Cabos. Bitte wählen Sie den folgenden Tag oder ein anderes verfügbares Datum. Wir freuen uns darauf, mit Ihnen angeln zu gehen!',
  '明天的预订现已关闭。我们每天的预订截止时间为 Los Cabos 当地时间下午3点（3:00 PM）。请选择后一天或其他可预订的日期。期待带您出海钓鱼！',
  'कल की बुकिंग अब बंद हो चुकी है। हमारी दैनिक बुकिंग की समय सीमा Los Cabos के स्थानीय समय के अनुसार दोपहर 3:00 बजे है। कृपया अगला दिन या कोई अन्य उपलब्ध तारीख चुनें। हम आपको मछली पकड़ने ले जाने के लिए उत्सुक हैं!',
  '明日のご予約は締め切りました。毎日の予約締め切りは Los Cabos 現地時間の午後3時（3:00 PM）です。翌日または他の空いている日付をお選びください。皆さまを釣りにお連れできるのを楽しみにしています！');
const LATE_TODAY = L('Bookings for today are closed: bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. Please select another available date. We look forward to taking you fishing!',
  'Les réservations pour aujourd\'hui sont fermées : les réservations ferment à 15 h 00 (heure locale de Los Cabos) la veille de votre sortie de pêche. Veuillez choisir une autre date disponible. Au plaisir de vous emmener pêcher !',
  'Las reservas para hoy están cerradas: las reservas cierran a las 3:00 PM (hora local de Los Cabos) el día anterior a tu viaje de pesca. Por favor elige otra fecha disponible. ¡Esperamos llevarte a pescar!',
  'Buchungen für heute sind geschlossen: Buchungen schließen um 15:00 Uhr (Ortszeit Los Cabos) am Tag vor Ihrem Angelausflug. Bitte wählen Sie ein anderes verfügbares Datum. Wir freuen uns darauf, mit Ihnen angeln zu gehen!',
  '今天的预订已关闭：预订在出海钓鱼前一天的下午3点（Los Cabos 当地时间）截止。请选择其他可预订的日期。期待带您出海钓鱼！',
  'आज की बुकिंग बंद है: बुकिंग आपकी फिशिंग ट्रिप से एक दिन पहले दोपहर 3:00 बजे (Los Cabos का स्थानीय समय) बंद हो जाती है। कृपया कोई अन्य उपलब्ध तारीख चुनें। हम आपको मछली पकड़ने ले जाने के लिए उत्सुक हैं!',
  '本日のご予約は締め切りました：ご予約は釣行日の前日午後3時（Los Cabos 現地時間）に締め切られます。他の空いている日付をお選びください。皆さまを釣りにお連れできるのを楽しみにしています！');
const NO_BYPASS = L('All bookings are made online, by every guest, with the same rules: we cannot make exceptions, arrange a booking by phone or WhatsApp, pass a message to the owner or the captain, share personal phone numbers, or take a payment outside the booking page.',
  'Toutes les réservations se font en ligne, pour tous les clients, avec les mêmes règles : nous ne pouvons pas faire d\'exception, organiser une réservation par téléphone ou WhatsApp, transmettre un message au propriétaire ou au capitaine, communiquer de numéro personnel, ni accepter un paiement en dehors de la page de réservation.',
  'Todas las reservas se hacen en línea, para todos los clientes, con las mismas reglas: no podemos hacer excepciones, organizar una reserva por teléfono o WhatsApp, pasar un mensaje al dueño o al capitán, compartir números personales ni aceptar un pago fuera de la página de reservas.',
  'Alle Buchungen erfolgen online, für alle Gäste nach denselben Regeln: Wir können keine Ausnahmen machen, keine Buchung per Telefon oder WhatsApp vornehmen, keine Nachricht an den Eigentümer oder den Kapitän weitergeben, keine privaten Telefonnummern herausgeben und keine Zahlung außerhalb der Buchungsseite annehmen.',
  '所有预订均在线完成，所有客人适用相同的规则：我们无法破例，无法通过电话或 WhatsApp 安排预订，无法向船东或船长转达消息，无法提供个人电话号码，也无法在预订页面以外收款。',
  'सभी बुकिंग ऑनलाइन होती हैं, हर मेहमान के लिए एक जैसे नियमों के साथ: हम कोई अपवाद नहीं कर सकते, फ़ोन या WhatsApp से बुकिंग की व्यवस्था नहीं कर सकते, मालिक या कप्तान तक कोई संदेश नहीं पहुँचा सकते, निजी फ़ोन नंबर साझा नहीं कर सकते, और बुकिंग पेज के बाहर कोई भुगतान स्वीकार नहीं कर सकते।',
  'すべてのご予約は、すべてのお客様に同じルールでオンラインで承っております。例外の対応、電話やWhatsAppでの予約手配、オーナーや船長への伝言、個人の電話番号のお知らせ、予約ページ以外でのお支払いの受け付けはできません。');
const BALANCE_ANSWER = L('💵 Your deposit secures your fishing trip. The remaining balance is payable in cash directly to your captain on the day of your trip — there is no ATM at the marina, so please bring enough cash. Please do not send additional payments via Wise, Stripe or bank transfer without our prior written approval.',
  "💵 Votre acompte réserve votre sortie de pêche. Le solde restant se paie en espèces, directement à votre capitaine, le jour de votre sortie — il n'y a pas de distributeur à la marina, prévoyez donc suffisamment d'espèces. Merci de ne pas envoyer de paiement supplémentaire par Wise, Stripe ou virement bancaire sans notre accord écrit préalable.",
  '💵 Tu depósito asegura tu viaje de pesca. El saldo restante se paga en efectivo, directamente a tu capitán, el día de tu viaje — no hay cajero automático en la marina, así que trae suficiente efectivo. Por favor no envíes pagos adicionales por Wise, Stripe o transferencia bancaria sin nuestra autorización previa por escrito.',
  '💵 Ihre Anzahlung sichert Ihren Angelausflug. Der Restbetrag ist am Tag Ihrer Tour in bar direkt an Ihren Kapitän zu zahlen — an der Marina gibt es keinen Geldautomaten, bitte bringen Sie daher genügend Bargeld mit. Bitte senden Sie ohne unsere vorherige schriftliche Zustimmung keine zusätzlichen Zahlungen per Wise, Stripe oder Banküberweisung.',
  '💵 您的定金可为您保留这次海钓行程。尾款请于出海当天以现金直接支付给您的船长 — 码头没有自动取款机，请携带足够的现金。未经我们事先书面同意，请勿通过 Wise、Stripe 或银行转账发送任何额外付款。',
  '💵 आपकी अग्रिम राशि आपकी फिशिंग ट्रिप सुरक्षित करती है। शेष राशि ट्रिप के दिन नकद में सीधे आपके कप्तान को देनी होती है — मरीना पर कोई एटीएम नहीं है, इसलिए कृपया पर्याप्त नकद साथ लाएँ। कृपया हमारी पूर्व लिखित स्वीकृति के बिना Wise, Stripe या बैंक ट्रांसफ़र से कोई अतिरिक्त भुगतान न भेजें।',
  '💵 前金（デポジット）のお支払いで釣行のご予約が確保されます。残金は釣行当日、現金で船長に直接お支払いください — マリーナにはATMがありませんので、十分な現金をご用意ください。事前に当社の書面による承認がない限り、Wise、Stripe、銀行振込による追加のお支払いはお送りにならないでください。');
const tierTxt = (id: string) => { const n = tier(id); return n ? '$'.repeat(n) : ''; };

function join(parts: Record<Lang, string>[]): Record<Lang, string> {
  return each((lg) => parts.map((x) => x[lg]).join('\n\n'));
}

/** First really bookable offer from `from` (day after tomorrow after 15:00): that date if a boat suits the request,
 * otherwise the next available dates (findOptions/dayStates — the same engine as /book-now), with calendar links. */
async function offerFrom(d: D1Database, from: string, c: Ctx, pref: Boat | null): Promise<{ text: Record<Lang, string>; actions: Act[] } | null> {
  const hours = (c.hours ?? (pref && durationsOf(pref).length === 1 ? durationsOf(pref)[0] : 6)) as 6 | 8;
  let o;
  try { o = await findOptions(d, { date: from, hours, people: c.people ?? null, boat: pref?.id ?? null }); } catch { return null; }
  const prefOk = !!o.preferred?.available;
  const free = prefOk || o.boats.length > 0;
  const dates = free ? [from] : o.nextDates.slice(0, 3);
  if (!dates.length) return null;
  const boatId = prefOk ? pref!.id : (!free && o.nextDatesFor) || null;
  const F = fmtDate(dates[0]);
  const on = pref && prefOk, n = pref?.number;
  const list = (lg: Lang) => dates.map((x) => '• ' + fmtDate(x)[lg]).join('\n');
  const text = free
    ? L(`📅 ${F.en} is open for booking${on ? ` on Boat #${n}` : ''}.`, `📅 Le ${F.fr} est ouvert à la réservation${on ? ` sur le bateau #${n}` : ''}.`, `📅 El ${F.es} está abierto para reservar${on ? ` en el bote #${n}` : ''}.`,
      `📅 ${F.de} ist buchbar${on ? ` mit Boot #${n}` : ''}.`, `📅 ${F.zh}可以预订${on ? `（${n}号船）` : ''}。`, `📅 ${F.hi} बुकिंग के लिए खुला है${on ? ` (नाव #${n} पर)` : ''}।`, `📅 ${F.ja}はご予約いただけます${on ? `（ボート#${n}）` : ''}。`)
    : L(`📅 Next available dates:\n${list('en')}`, `📅 Prochaines dates disponibles :\n${list('fr')}`, `📅 Próximas fechas disponibles:\n${list('es')}`,
      `📅 Nächste verfügbare Termine:\n${list('de')}`, `📅 最近可预订的日期：\n${list('zh')}`, `📅 अगली उपलब्ध तारीखें:\n${list('hi')}`, `📅 次に空いている日付：\n${list('ja')}`);
  const actions: Act[] = dates.map((x) => ({ type: 'book', url: bookLink(boatId, { ...c, date: x }), label: each((lg) => `📅 ${fmtDate(x)[lg]}`) }));
  return { text, actions };
}

export async function answer(env: AiEnv, d: D1Database, text: string, prev: Ctx, ip: string): Promise<Reply | null> {
  const today = localToday();
  let p = parse(text, today), source: Reply['source'] = 'rules';
  const understood = (x: Parsed) => !!(x.date || x.choices || x.pastDate || x.hours || x.people || x.boat || x.handoff || x.status);
  // the AI only fills what the rules could not read ("mes trois potes" = 4 people, "le jour de Noël" = 25 Dec…)
  const partial = !p.handoff && !p.status && (!(p.date || p.choices || p.pastDate) || p.people == null) && text.split(/\s+/).length >= 4;
  if (!understood(p) || partial) {
    const a = await aiParse(env, d, text, today, ip);
    if (a && understood(a)) {
      const before = understood(p);
      for (const k of ['hours', 'people', 'boat', 'handoff'] as const) if (p[k] == null && a[k] != null) (p as Record<string, unknown>)[k] = a[k];
      if (!(p.date || p.choices || p.pastDate)) { if (a.date) p.date = a.date; else if (a.choices) p.choices = a.choices; else if (a.pastDate) p.pastDate = a.pastDate; }
      p.wantsPrice = p.wantsPrice || a.wantsPrice;
      if (!before || understood(p)) source = 'ai';
    }
  }
  const c: Ctx = { ...prev };
  for (const k of ['date', 'hours', 'people', 'boat'] as const) if (p[k] != null) (c as Record<string, unknown>)[k] = p[k];
  if (p.choices || p.pastDate) delete c.date;
  const out = (t: Record<Lang, string>, actions: Act[] = []): Reply => ({ text: t, actions, ctx: c, source });

  /* ---- booking deadline (owner 2026-12-01): 15:00 Los Cabos time the day before, server clock, no exception ----
   * A late request (tomorrow after 15:00, or today) and any attempt to get around the online booking get a polite,
   * fixed refusal + the first date that can really be booked, with direct calendar access. No number, no WhatsApp,
   * no contact form, nothing is sent to the owner. */
  const tomorrow = addDays(today, 1);
  const closedTomorrow = cutoffPassed(tomorrow);
  const asked = p.date ?? (p.choices || p.pastDate ? undefined : prev.date);
  const lateDay = p.handoff === 'today' ? today : asked && asked >= today && asked <= tomorrow && cutoffPassed(asked) ? asked : (p.bypass && closedTomorrow) || (p.mentionsSoon && closedTomorrow && !p.date) ? tomorrow : null;
  if (lateDay || p.bypass) {
    if (lateDay) delete c.date;
    const pb = c.boat ? (await loadBoats(d)).find((b) => b.active && b.number === c.boat) ?? null : null;
    const head = lateDay ? (lateDay === today && p.handoff === 'today' ? LATE_TODAY : LATE_TOMORROW) : null;
    const parts = [...(head ? [head] : []), ...(p.bypass ? [NO_BYPASS] : [])];
    const offer = await offerFrom(d, firstBookableDate(), c, pb);
    if (offer) parts.push(offer.text);
    return out(join(parts), offer ? offer.actions : [{ type: 'book', url: '/book-now', label: CAL }]);
  }

  // balance payment policy (owner rule 2026-12-14, calm wording): the balance is ALWAYS paid in cash directly to the captain —
  // never suggested by Wise, Stripe, card or transfer, whatever the question.
  if (p.balance && !p.date && !p.boat) return out(BALANCE_ANSWER, [{ type: 'book', url: '/book-now', label: CAL }]);

  // hand-offs: the team answers through the contact form (2026-12-01: no public WhatsApp)
  if (p.handoff === 'tournament' || p.handoff === 'custom') return out(L('🏆 Tournaments and custom trips are arranged with our team: send your request with the contact form.', '🏆 Les tournois et sorties sur mesure s\'organisent avec notre équipe : envoyez votre demande avec le formulaire de contact.', '🏆 Los torneos y viajes a la medida se organizan con nuestro equipo: envía tu solicitud con el formulario de contacto.',
    '🏆 Turniere und individuelle Touren werden mit unserem Team organisiert: Senden Sie Ihre Anfrage über das Kontaktformular.', '🏆 比赛和定制行程由我们的团队安排：请通过联系表单发送您的请求。', '🏆 टूर्नामेंट और कस्टम ट्रिप हमारी टीम के साथ तय किए जाते हैं: अपना अनुरोध संपर्क फ़ॉर्म से भेजें।', '🏆 トーナメントやカスタムツアーは当チームが手配いたします。お問い合わせフォームからご依頼をお送りください。'), [WA]);
  if (p.handoff === 'big_group') return out(L('👥 Our boats take up to 10 people each. For a larger group our team can combine boats — send your request with the contact form.', '👥 Nos bateaux prennent jusqu\'à 10 personnes chacun. Pour un groupe plus grand, notre équipe peut combiner plusieurs bateaux — envoyez votre demande avec le formulaire de contact.', '👥 Nuestros botes llevan hasta 10 personas cada uno. Para un grupo más grande, nuestro equipo puede combinar botes — envía tu solicitud con el formulario de contacto.',
    '👥 Unsere Boote nehmen jeweils bis zu 10 Personen auf. Für eine größere Gruppe kann unser Team mehrere Boote kombinieren — senden Sie Ihre Anfrage über das Kontaktformular.', '👥 我们每条船最多可载10人。人数更多的团体，我们的团队可以安排多条船 — 请通过联系表单发送您的请求。', '👥 हमारी हर नाव में अधिकतम 10 लोग आ सकते हैं। बड़े समूह के लिए हमारी टीम कई नावें मिला सकती है — अपना अनुरोध संपर्क फ़ॉर्म से भेजें।', '👥 各ボートの定員は最大10名です。より大人数のグループの場合は、当チームが複数のボートを組み合わせることができます — お問い合わせフォームからご依頼をお送りください。'), [WA]);
  if (p.handoff === 'human') return out(L('🙋 Of course — our team answers every message sent with the contact form.', '🙋 Bien sûr — notre équipe répond à chaque message envoyé avec le formulaire de contact.', '🙋 Claro — nuestro equipo responde cada mensaje enviado con el formulario de contacto.',
    '🙋 Natürlich — unser Team beantwortet jede Nachricht, die über das Kontaktformular gesendet wird.', '🙋 当然可以 — 我们的团队会回复通过联系表单发送的每一条消息。', '🙋 बिल्कुल — हमारी टीम संपर्क फ़ॉर्म से भेजे गए हर संदेश का जवाब देती है।', '🙋 もちろんです — お問い合わせフォームから送信されたすべてのメッセージに当チームがお返事します。'), [WA]);
  if (p.status) { const s = p.status; return out(L(`🔒 For your privacy, booking ${s} is shown only through the private link in your booking email ("View your booking"). Can't find it? Reply to your booking email or use the contact form.`, `🔒 Pour votre confidentialité, la réservation ${s} n'est visible que par le lien privé de votre email de réservation (« View your booking »). Introuvable ? Répondez à votre email de réservation ou utilisez le formulaire de contact.`, `🔒 Por tu privacidad, la reserva ${s} solo se muestra con el enlace privado de tu correo de reserva ("View your booking"). ¿No lo encuentras? Responde a tu correo de reserva o usa el formulario de contacto.`,
    `🔒 Zum Schutz Ihrer Privatsphäre wird die Buchung ${s} nur über den privaten Link in Ihrer Buchungs-E-Mail angezeigt („View your booking"). Nicht gefunden? Antworten Sie auf Ihre Buchungs-E-Mail oder nutzen Sie das Kontaktformular.`, `🔒 为保护您的隐私，预订 ${s} 只能通过预订邮件中的私人链接（"View your booking"）查看。找不到？请回复您的预订邮件或使用联系表单。`, `🔒 आपकी गोपनीयता के लिए, बुकिंग ${s} केवल आपके बुकिंग ईमेल के निजी लिंक ("View your booking") से ही दिखाई जाती है। नहीं मिल रहा? अपने बुकिंग ईमेल का जवाब दें या संपर्क फ़ॉर्म का उपयोग करें।`, `🔒 プライバシー保護のため、予約 ${s} は予約メール内の専用リンク（「View your booking」）からのみご確認いただけます。見つからない場合は、予約メールにご返信いただくか、お問い合わせフォームをご利用ください。`), [WA]); }
  if (p.choices) {
    const [a, b] = p.choices.map(fmtDate);
    return out(L(`📅 Just to be sure: do you mean ${a.en} or ${b.en}? Write the date with the month (e.g. "14 December").`, `📅 Pour être sûr : vous parlez du ${a.fr} ou du ${b.fr} ? Écrivez la date avec le mois (ex. « 14 décembre »).`, `📅 Para estar seguros: ¿te refieres al ${a.es} o al ${b.es}? Escribe la fecha con el mes (ej. "14 de diciembre").`,
      `📅 Nur zur Sicherheit: Meinen Sie ${a.de} oder ${b.de}? Schreiben Sie das Datum mit dem Monat (z. B. „14. Dezember").`, `📅 为了确认：您指的是${a.zh}还是${b.zh}？请写出带月份的日期（例如"12月14日"）。`, `📅 बस पक्का करने के लिए: क्या आपका मतलब ${a.hi} है या ${b.hi}? कृपया तारीख महीने के साथ लिखें (जैसे "14 दिसंबर")।`, `📅 念のため確認させてください：${a.ja}と${b.ja}のどちらでしょうか？月を含めて日付をご記入ください（例：「12月14日」）。`));
  }
  if (p.pastDate) return out(L('📅 That date has already passed — which date would you like?', '📅 Cette date est déjà passée — quelle date souhaitez-vous ?', '📅 Esa fecha ya pasó — ¿qué fecha te gustaría?',
    '📅 Dieses Datum ist bereits vorbei — welches Datum möchten Sie?', '📅 该日期已经过去 — 您想选择哪一天？', '📅 वह तारीख बीत चुकी है — आप कौन सी तारीख चाहेंगे?', '📅 その日付はすでに過ぎています — ご希望の日付を教えてください。'));
  if (!understood(p) && !p.wantsPrice && !p.wantsBooking) return null; // nothing concrete: the chat keeps its own answer
  if (!(p.date || p.hours || p.people || p.boat || c.date || c.boat)) return null; // general price/booking question: the chat's own answer (from $350 / steps)
  if (p.wantsPrice && !c.date) return null; // "how much for 4 people?" → the chat's own price answer (From $350 / From $600, Book Now)

  const list = (await loadBoats(d)).filter((b) => b.active);
  const pref = c.boat ? list.find((b) => b.number === c.boat) : undefined;
  if (c.boat && !pref) { const n = c.boat; return out(L(`🚤 Boat #${n} cannot be booked online. Our boats are #1 to #10 — see them all on the boats page.`, `🚤 Le bateau #${n} n'est pas réservable en ligne. Nos bateaux vont du #1 au #10 — voyez-les sur la page des bateaux.`, `🚤 El bote #${n} no se puede reservar en línea. Nuestros botes van del #1 al #10 — míralos en la página de botes.`,
    `🚤 Boot #${n} kann nicht online gebucht werden. Unsere Boote sind #1 bis #10 — alle finden Sie auf der Bootsseite.`, `🚤 ${n}号船无法在线预订。我们的船为1号至10号（#1 至 #10）— 请在船只页面查看全部船只。`, `🚤 नाव #${n} ऑनलाइन बुक नहीं की जा सकती। हमारी नावें #1 से #10 तक हैं — सभी नावें नावों वाले पेज पर देखें।`, `🚤 ボート#${n}はオンラインでご予約いただけません。当社のボートは#1〜#10です — ボートのページですべてご覧いただけます。`),
    [{ type: 'link', url: '/fishing-boats', label: L('🚤 See the boats', '🚤 Voir les bateaux', '🚤 Ver los botes', '🚤 Boote ansehen', '🚤 查看船只', '🚤 नावें देखें', '🚤 ボートを見る') }]); }
  if (pref && c.hours && !durationsOf(pref).includes(c.hours)) { const only = durationsOf(pref).join(' / '), n = pref.number; return out(L(`🚤 Boat #${n} offers ${only}-hour trips only.`, `🚤 Le bateau #${n} propose uniquement des sorties de ${only} h.`, `🚤 El bote #${n} solo ofrece viajes de ${only} horas.`,
    `🚤 Boot #${n} bietet nur Touren von ${only} Stunden an.`, `🚤 ${n}号船仅提供${only}小时的行程。`, `🚤 नाव #${n} केवल ${only} घंटे की ट्रिप देती है।`, `🚤 ボート#${n}は${only}時間のツアーのみとなります。`)); }
  if (pref && c.people && c.people > Math.min(pref.capacity, 10)) { c.boat = undefined; const n = pref.number, cap = Math.min(pref.capacity, 10), P0 = c.people; return out(L(`👥 Boat #${n} takes up to ${cap} people. Tell me the date and duration and I'll find a boat for ${P0}.`, `👥 Le bateau #${n} prend jusqu'à ${cap} personnes. Donnez-moi la date et la durée et je trouve un bateau pour ${P0}.`, `👥 El bote #${n} lleva hasta ${cap} personas. Dime la fecha y la duración y busco un bote para ${P0}.`,
    `👥 Boot #${n} nimmt bis zu ${cap} Personen auf. Nennen Sie mir Datum und Dauer, und ich finde ein Boot für ${P0}.`, `👥 ${n}号船最多可载${cap}人。请告诉我日期和时长，我来为${P0}人找一条船。`, `👥 नाव #${n} में अधिकतम ${cap} लोग आ सकते हैं। मुझे तारीख और अवधि बताइए, मैं ${P0} लोगों के लिए नाव ढूँढ दूँगा।`, `👥 ボート#${n}の定員は最大${cap}名です。日付と時間を教えていただければ、${P0}名様に合うボートをお探しします。`)); }

  // ask only what is missing (date and duration are needed to check the calendar)
  if (pref && !c.hours && durationsOf(pref).length === 1) c.hours = durationsOf(pref)[0];
  const miss: Record<Lang, string>[] = [];
  if (!c.date) miss.push(L('the date', 'la date', 'la fecha', 'das Datum', '日期', 'तारीख', '日付'));
  if (!c.hours) miss.push(L('6 or 8 hours', '6 ou 8 heures', '6 u 8 horas', '6 oder 8 Stunden', '6小时还是8小时', '6 या 8 घंटे', '6時間か8時間か'));
  if (!c.people) miss.push(L('how many people', 'le nombre de personnes', 'cuántas personas', 'wie viele Personen', '人数', 'कितने लोग', '人数'));
  if (!c.date || !c.hours) {
    const lst = (lg: Lang) => miss.map((m) => m[lg]).join(lg === 'zh' || lg === 'ja' ? '、' : ', ');
    return out(L(`🎣 Happy to check the calendar! Please tell me ${lst('en')}.`, `🎣 Avec plaisir, je regarde le calendrier ! Dites-moi ${lst('fr')}.`, `🎣 ¡Con gusto reviso el calendario! Dime ${lst('es')}.`,
      `🎣 Gerne schaue ich in den Kalender! Bitte nennen Sie mir ${lst('de')}.`, `🎣 很乐意为您查看日历！请告诉我${lst('zh')}。`, `🎣 मैं ख़ुशी से कैलेंडर देखता हूँ! कृपया मुझे ${lst('hi')} बताइए।`, `🎣 喜んでカレンダーを確認します！${lst('ja')}を教えてください。`));
  }

  let o;
  try { o = await findOptions(d, { date: c.date, hours: c.hours, people: c.people ?? null, boat: pref?.id ?? null }); }
  catch (e) { console.log('assist options error', String(e).slice(0, 120)); return out(L('⚠️ I can\'t reach the booking calendar right now. Please open the booking calendar to see live availability.', '⚠️ Je n\'arrive pas à consulter le calendrier pour le moment. Ouvrez le calendrier de réservation pour voir les disponibilités en direct.', '⚠️ No puedo consultar el calendario en este momento. Abre el calendario de reservas para ver la disponibilidad en vivo.',
    '⚠️ Ich kann den Buchungskalender gerade nicht erreichen. Bitte öffnen Sie den Buchungskalender, um die aktuelle Verfügbarkeit zu sehen.', '⚠️ 目前无法访问预订日历。请打开预订日历查看实时空位情况。', '⚠️ मैं अभी बुकिंग कैलेंडर तक नहीं पहुँच पा रहा हूँ। लाइव उपलब्धता देखने के लिए कृपया बुकिंग कैलेंडर खोलें।', '⚠️ 現在、予約カレンダーに接続できません。予約カレンダーを開いて最新の空き状況をご確認ください。'), [{ type: 'book', url: bookLink(pref?.id ?? null, c), label: CAL }]); }
  const D = fmtDate(c.date), H = c.hours, P = c.people;
  // past the booking deadline (15:00 the day before; normally caught above) → same refusal + the first bookable date
  if (o.dateState === 'ok' && list.length && (await dayStates(d, (pref ?? list[0]).id, c.date, c.date))[c.date] === 'too_soon') {
    const late = c.date === addDays(localToday(), 1) ? LATE_TOMORROW : LATE_TODAY; delete c.date;
    const offer = await offerFrom(d, firstBookableDate(), c, pref ?? null);
    return out(join([late, ...(offer ? [offer.text] : [])]), offer ? offer.actions : [{ type: 'book', url: '/book-now', label: CAL }]);
  }
  const group = (lg: Lang) => (P ? { en: `, ${P} ${P > 1 ? 'people' : 'person'}`, fr: `, ${P} personne${P > 1 ? 's' : ''}`, es: `, ${P} persona${P > 1 ? 's' : ''}`,
    de: `, ${P} ${P > 1 ? 'Personen' : 'Person'}`, zh: `，${P}人`, hi: `, ${P} ${P > 1 ? 'लोग' : 'व्यक्ति'}`, ja: `、${P}名` }[lg] : '');
  if (o.dateState !== 'ok') return out(L(`📅 ${D.en} cannot be booked online (bookings are open up to 12 months ahead and close at 3:00 PM Los Cabos time the day before the trip).`, `📅 Le ${D.fr} n'est pas réservable en ligne (réservations ouvertes jusqu'à 12 mois à l'avance, fermées à 15 h, heure de Los Cabos, la veille de la sortie).`, `📅 El ${D.es} no se puede reservar en línea (reservas abiertas hasta 12 meses antes, cierran a las 3:00 PM hora de Los Cabos el día anterior al viaje).`,
    `📅 Am ${D.de} ist keine Online-Buchung möglich (Buchungen sind bis zu 12 Monate im Voraus möglich und schließen um 15:00 Uhr Ortszeit Los Cabos am Tag vor der Tour).`, `📅 ${D.zh}无法在线预订（最多可提前12个月预订，并在出行前一天下午3点（Los Cabos 时间）截止）。`, `📅 ${D.hi} ऑनलाइन बुक नहीं किया जा सकता (बुकिंग 12 महीने पहले तक खुली रहती है और ट्रिप से एक दिन पहले दोपहर 3:00 बजे, Los Cabos समय, बंद हो जाती है)।`, `📅 ${D.ja}はオンラインでご予約いただけません（ご予約は12か月先まで受け付けており、出航前日の午後3時（Los Cabos 時間）に締め切られます）。`), [{ type: 'book', url: '/book-now', label: CAL }]);

  // the boat asked for is free → its exact price (same rule as SHOW MY PRICE: boat + duration + date chosen; same anti-scraping limits)
  if (pref && o.preferred?.available) {
    const total = priceOf(pref, H);
    const showPrice = total != null && (await rateLimit(d, `quote:h:${ip}`, 40, 3600)) && (await rateLimit(d, `quote:d:${ip}`, 120, 86400));
    const T = showPrice ? usd(total!) : '', DP = usd(pref.deposit_usd), BL = showPrice ? usd(total! - pref.deposit_usd) : '';
    const pr = showPrice ? L(`Total charter price: **${T}** — deposit ${DP} online, balance ${BL} in cash, paid directly to your captain on the day.`, `Prix total de la sortie : **${T}** — acompte ${DP} en ligne, solde ${BL} en espèces, payé directement à votre capitaine le jour même.`, `Precio total del viaje: **${T}** — depósito ${DP} en línea, saldo ${BL} en efectivo, pagado directamente a tu capitán el día del viaje.`,
      `Gesamtpreis der Tour: **${T}** — Anzahlung ${DP} online, Restbetrag ${BL} in bar direkt an Ihren Kapitän am Tag der Tour.`, `包船总价：**${T}** — 定金 ${DP} 在线支付，尾款 ${BL} 于出海当天以现金直接支付给您的船长。`, `चार्टर की कुल कीमत: **${T}** — अग्रिम राशि ${DP} ऑनलाइन, शेष राशि ${BL} उसी दिन नकद में सीधे आपके कप्तान को।`, `チャーター料金合計：**${T}** — 前金（デポジット）${DP}はオンラインで、残金${BL}は当日現金で船長に直接お支払いください。`)
      : L('Tap the button to see your price.', 'Touchez le bouton pour voir votre prix.', 'Toca el botón para ver tu precio.', 'Tippen Sie auf die Schaltfläche, um Ihren Preis zu sehen.', '点击按钮查看您的价格。', 'अपनी कीमत देखने के लिए बटन पर टैप करें।', 'ボタンをタップして料金をご確認ください。');
    const n = pref.number, ft = pref.size_ft, cap = Math.min(pref.capacity, 10);
    return out(join([L(`✅ Boat #${n} (${ft} ft, up to ${cap} people) is available on ${D.en} for ${H === 8 ? "an" : "a"} ${H}-hour trip${group("en")}.`, `✅ Le bateau #${n} (${ft} ft, jusqu'à ${cap} personnes) est disponible le ${D.fr} pour une sortie de ${H} h${group('fr')}.`, `✅ El bote #${n} (${ft} ft, hasta ${cap} personas) está disponible el ${D.es} para un viaje de ${H} horas${group('es')}.`,
      `✅ Boot #${n} (${ft} ft, bis zu ${cap} Personen) ist am ${D.de} für eine ${H}-stündige Tour verfügbar${group('de')}.`, `✅ ${n}号船（${ft} ft，最多${cap}人）在${D.zh}可预订${H}小时的行程${group('zh')}。`, `✅ नाव #${n} (${ft} ft, अधिकतम ${cap} लोग) ${D.hi} को ${H} घंटे की ट्रिप के लिए उपलब्ध है${group('hi')}।`, `✅ ボート#${n}（${ft} ft、最大${cap}名）は${D.ja}に${H}時間のツアーでご利用いただけます${group('ja')}。`),
      pr, L('Nothing is reserved yet: your booking is confirmed only once your deposit has been received and verified — the booking form takes you through it.', 'Rien n\'est encore réservé : votre réservation n\'est confirmée qu\'une fois l\'acompte reçu et vérifié — le formulaire de réservation vous guide.', 'Aún no hay nada reservado: tu reserva se confirma solo cuando el depósito se ha recibido y verificado — el formulario de reserva te guía.',
        'Noch ist nichts reserviert: Ihre Buchung ist erst bestätigt, wenn Ihre Anzahlung eingegangen und geprüft ist — das Buchungsformular führt Sie durch alle Schritte.', '目前尚未为您保留任何船只：只有在收到并核实您的定金后，您的预订才会确认 — 预订表单会一步步引导您完成。', 'अभी कुछ भी आरक्षित नहीं है: आपकी बुकिंग तभी पक्की होती है जब आपकी अग्रिम राशि प्राप्त और सत्यापित हो जाती है — बुकिंग फ़ॉर्म आपको पूरी प्रक्रिया में मार्गदर्शन देता है।', 'まだ何も予約されていません：ご予約は前金の受領と確認が済んだ時点で確定となります — 予約フォームがご案内します。')]), [boatAct({ id: pref.id, number: pref.number, capacity: pref.capacity }, c), WA]);
  }
  const fitTxt = !o.preferred?.fits && P;
  const head = pref ? ((n: number, cap: number) => L(`❌ Boat #${n} is not available online on ${D.en} for ${H} hours${fitTxt ? ` (it takes up to ${cap} people)` : ''}.`, `❌ Le bateau #${n} n'est pas disponible en ligne le ${D.fr} pour ${H} h${fitTxt ? ` (il prend jusqu'à ${cap} personnes)` : ''}.`, `❌ El bote #${n} no está disponible en línea el ${D.es} por ${H} horas${fitTxt ? ` (lleva hasta ${cap} personas)` : ''}.`,
    `❌ Boot #${n} ist am ${D.de} für ${H} Stunden nicht online verfügbar${fitTxt ? ` (es nimmt bis zu ${cap} Personen auf)` : ''}.`, `❌ ${n}号船在${D.zh}的${H}小时行程无法在线预订${fitTxt ? `（最多可载${cap}人）` : ''}。`, `❌ नाव #${n} ${D.hi} को ${H} घंटे के लिए ऑनलाइन उपलब्ध नहीं है${fitTxt ? ` (इसमें अधिकतम ${cap} लोग आ सकते हैं)` : ''}।`, `❌ ボート#${n}は${D.ja}の${H}時間ツアーではオンラインでご利用いただけません${fitTxt ? `（定員は最大${cap}名です）` : ''}。`))(pref.number, Math.min(pref.capacity, 10)) : null;
  const others = o.boats.filter((x) => x.id !== pref?.id);
  if (others.length) {
    // recommendation: the boats that fit the group, closest size first (a 4-person group is not sent to the 10-person boat first)
    const pick = [...others].sort((a, b) => (P ? Math.min(a.capacity, 10) - Math.min(b.capacity, 10) : 0) || tier(a.id) - tier(b.id) || a.number - b.number).slice(0, 4);
    const LINE: Record<Lang, (n: number, ft: number, cap: number, tt: string) => string> = {
      en: (n, ft, cap, tt) => `• Boat #${n} — ${ft} ft, up to ${cap} ${tt}`, fr: (n, ft, cap, tt) => `• Bateau #${n} — ${ft} ft, jusqu'à ${cap} ${tt}`, es: (n, ft, cap, tt) => `• Bote #${n} — ${ft} ft, hasta ${cap} ${tt}`,
      de: (n, ft, cap, tt) => `• Boot #${n} — ${ft} ft, bis zu ${cap} ${tt}`, zh: (n, ft, cap, tt) => `• ${n}号船 — ${ft} ft，最多${cap}人 ${tt}`, hi: (n, ft, cap, tt) => `• नाव #${n} — ${ft} ft, अधिकतम ${cap} ${tt}`, ja: (n, ft, cap, tt) => `• ボート#${n} — ${ft} ft、最大${cap}名 ${tt}` };
    const lines = (lg: Lang) => pick.map((x) => LINE[lg](x.number, x.sizeFt, Math.min(x.capacity, 10), tierTxt(x.id))).join('\n');
    return out(join([...(head ? [head] : []), L(`🚤 Available on ${D.en}, ${H} hours${group('en')}:\n${lines('en')}`, `🚤 Disponibles le ${D.fr}, ${H} h${group('fr')} :\n${lines('fr')}`, `🚤 Disponibles el ${D.es}, ${H} horas${group('es')}:\n${lines('es')}`,
      `🚤 Verfügbar am ${D.de}, ${H} Stunden${group('de')}:\n${lines('de')}`, `🚤 ${D.zh}，${H}小时${group('zh')}，可预订的船只：\n${lines('zh')}`, `🚤 ${D.hi}, ${H} घंटे${group('hi')} के लिए उपलब्ध:\n${lines('hi')}`, `🚤 ${D.ja}、${H}時間${group('ja')}でご利用いただけるボート：\n${lines('ja')}`),
      P ? L('Tap a boat to see its price and book.', 'Touchez un bateau pour voir son prix et réserver.', 'Toca un bote para ver su precio y reservar.', 'Tippen Sie auf ein Boot, um seinen Preis zu sehen und zu buchen.', '点击一条船即可查看价格并预订。', 'कीमत देखने और बुक करने के लिए किसी नाव पर टैप करें।', 'ボートをタップすると料金の確認とご予約ができます。')
        : L('How many people will be aboard? I\'ll pick the right size.', 'Combien de personnes à bord ? Je vous indiquerai la bonne taille.', '¿Cuántas personas a bordo? Te diré el tamaño adecuado.', 'Wie viele Personen werden an Bord sein? Ich suche die passende Größe aus.', '船上会有几个人？我来为您挑选合适大小的船。', 'नाव पर कितने लोग होंगे? मैं सही आकार की नाव चुनूँगा।', '何名様でご乗船されますか？最適なサイズのボートをお選びします。')]), [...pick.map((x) => boatAct(x, c)), WA]);
  }
  if (o.nextDates.length) {
    const forBoat = o.nextDatesFor ? list.find((x) => x.id === o.nextDatesFor) : null;
    const fb = forBoat?.number;
    const lines = (lg: Lang) => o.nextDates.map((x) => `• ${fmtDate(x)[lg]}`).join('\n');
    return out(join([...(head ? [head] : []), L(`No boat is available online on ${D.en} for this request. Next available dates${forBoat ? ` for Boat #${fb}` : ''}:\n${lines('en')}`, `Aucun bateau n'est disponible en ligne le ${D.fr} pour cette demande. Prochaines dates disponibles${forBoat ? ` pour le bateau #${fb}` : ''} :\n${lines('fr')}`, `Ningún bote está disponible en línea el ${D.es} para esta solicitud. Próximas fechas disponibles${forBoat ? ` para el bote #${fb}` : ''}:\n${lines('es')}`,
      `Für diese Anfrage ist am ${D.de} kein Boot online verfügbar. Nächste verfügbare Termine${forBoat ? ` für Boot #${fb}` : ''}:\n${lines('de')}`, `${D.zh}没有符合此需求、可在线预订的船只。${forBoat ? `${fb}号船` : ''}最近可预订的日期：\n${lines('zh')}`, `${D.hi} को इस अनुरोध के लिए कोई नाव ऑनलाइन उपलब्ध नहीं है। ${forBoat ? `नाव #${fb} के लिए ` : ''}अगली उपलब्ध तारीखें:\n${lines('hi')}`, `${D.ja}は、このご希望に合うボートがオンラインで空いていません。${forBoat ? `ボート#${fb}の` : ''}次に空いている日付：\n${lines('ja')}`)]),
      [...o.nextDates.slice(0, 3).map((x): Act => ({ type: 'book', url: bookLink(forBoat?.id ?? null, { ...c, date: x }), label: fmtDate(x) })), WA]);
  }
  return out(join([...(head ? [head] : []), L(`No boat is available online on ${D.en} for this request. Our team may still find a solution — send your request with the contact form.`, `Aucun bateau n'est disponible en ligne le ${D.fr} pour cette demande. Notre équipe peut encore trouver une solution — envoyez votre demande avec le formulaire de contact.`, `Ningún bote está disponible en línea el ${D.es} para esta solicitud. Nuestro equipo aún puede encontrar una solución — envía tu solicitud con el formulario de contacto.`,
    `Für diese Anfrage ist am ${D.de} kein Boot online verfügbar. Unser Team findet vielleicht trotzdem eine Lösung — senden Sie Ihre Anfrage über das Kontaktformular.`, `${D.zh}没有符合此需求、可在线预订的船只。我们的团队或许仍能找到解决办法 — 请通过联系表单发送您的请求。`, `${D.hi} को इस अनुरोध के लिए कोई नाव ऑनलाइन उपलब्ध नहीं है। हमारी टीम फिर भी कोई समाधान निकाल सकती है — अपना अनुरोध संपर्क फ़ॉर्म से भेजें।`, `${D.ja}は、このご希望に合うボートがオンラインで空いていません。当チームが解決策を見つけられる場合もあります — お問い合わせフォームからご依頼をお送りください。`)]), [WA]);
}

/** POST /api/chat/assist {text, ctx} → {ok, reply} | {ok:false} (the chat then keeps its own answer). */
export async function apiAssist(request: Request, env: BEnv) {
  // Fort Knox 2026-12-13: only our own pages may call the assistant (browsers always send Origin on a POST)
  const o = request.headers.get('origin');
  if (!o || hostOf(o) !== new URL(request.url).host) return json({ ok: false, error: 'Forbidden' }, 403);
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; ctx?: Record<string, unknown> };
  const text = String(body.text ?? '').slice(0, 500).trim();
  if (!text) return json({ ok: false }, 400);
  const d = await db(env);
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (!(await rateLimit(d, `assist:${ip}`, 60, 3600))) return json({ ok: false, error: 'rate' }, 429);
  const r = body.ctx || {};
  const prev: Ctx = {};
  if (typeof r.date === 'string' && isDate(r.date) && r.date >= localToday()) prev.date = r.date;
  if (r.hours === 6 || r.hours === 8) prev.hours = r.hours;
  if (Number.isInteger(r.people) && (r.people as number) >= 1 && (r.people as number) <= 10) prev.people = r.people as number;
  if (Number.isInteger(r.boat) && (r.boat as number) >= 1 && (r.boat as number) <= 10) prev.boat = r.boat as number;
  diag.ai = undefined;
  const reply = await answer(env as AiEnv, d, text, prev, ip);
  const dbg = (env as { SITE_ENV?: string }).SITE_ENV !== 'production' && new URL(request.url).searchParams.has('debug') ? { diag: { ...diag } } : {};
  return json(reply ? { ok: true, reply, ...dbg } : { ok: false, ...dbg }, 200, { 'cache-control': 'no-store' });
}
export type { Boat };
