// Chat assistant "brain" (2026-11-27). The site chat (public/js/efc-chat.js) keeps its look, its rules and its answers;
// it calls POST /api/chat/assist only for concrete booking questions (date, duration, group, boat, price, availability)
// and for questions its rules do not understand.
//
// Facts ALWAYS come from the booking system (same functions as /book-now): availability = findOptions/dayStates,
// prices = D1 prices table (owner-editable), boats = D1 boats. Texts are fixed templates in EN/FR/ES: the AI never writes
// a price, an availability or a confirmation. Workers AI (free daily allocation) is only used to UNDERSTAND a message the
// rules could not parse, and is capped (ASSIST_AI_DAILY_MAX calls/day, shared Free-plan quota → errors, never a bill).
import { db, boats as loadBoats, findOptions, dayStates, priceOf, durationsOf, type BEnv, type Boat } from './core';
import { json, rateLimit, localToday, addDays, isDate, cutoffPassed, firstBookableDate, CUTOFF_MSG } from './util';
import showcase from '../../src/data/boat-showcase.json';

type Lang = 'en' | 'fr' | 'es';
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
  uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 };
const N = `(\\d{1,2}|${Object.keys(NUM).join('|')})`;
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM[s]);
const MONTHS: Record<string, number> = { jan: 1, january: 1, janvier: 1, janv: 1, enero: 1, ene: 1, feb: 2, february: 2, fevrier: 2, fev: 2, febrero: 2, mar: 3, march: 3, mars: 3, marzo: 3,
  apr: 4, april: 4, avril: 4, avr: 4, abril: 4, abr: 4, may: 5, mai: 5, mayo: 5, jun: 6, june: 6, juin: 6, junio: 6, jul: 7, july: 7, juillet: 7, juil: 7, julio: 7,
  aug: 8, august: 8, aout: 8, agosto: 8, ago: 8, sep: 9, sept: 9, september: 9, septembre: 9, septiembre: 9, oct: 10, october: 10, octobre: 10, octubre: 10,
  nov: 11, november: 11, novembre: 11, noviembre: 11, dec: 12, december: 12, decembre: 12, dic: 12, diciembre: 12 };
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DOW: Record<string, number> = { sunday: 0, dimanche: 0, domingo: 0, monday: 1, lundi: 1, lunes: 1, tuesday: 2, mardi: 2, martes: 2, wednesday: 3, mercredi: 3, miercoles: 3,
  thursday: 4, jeudi: 4, jueves: 4, friday: 5, vendredi: 5, viernes: 5, saturday: 6, samedi: 6, sabado: 6 };
const DOWRE = Object.keys(DOW).join('|');
const pad = (n: number) => String(n).padStart(2, '0');
function nextOf(today: string, m: number, d: number, y?: number) {
  if (y) { const iso = `${y < 100 ? 2000 + y : y}-${pad(m)}-${pad(d)}`; return isDate(iso) ? iso : ''; }
  let yy = Number(today.slice(0, 4)); let iso = `${yy}-${pad(m)}-${pad(d)}`;
  if (isDate(iso) && iso < today) iso = `${++yy}-${pad(m)}-${pad(d)}`;
  return isDate(iso) ? iso : '';
}
export type Parsed = Ctx & { choices?: string[]; pastDate?: string; handoff?: 'tournament' | 'custom' | 'human' | 'today' | 'big_group'; status?: string; wantsPrice?: boolean; wantsBooking?: boolean; bypass?: string; mentionsSoon?: boolean };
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
export function parse(text: string, today: string): Parsed {
  const t = ` ${strip(text).replace(/[!?¡¿,;:()"«»]/g, ' ').replace(/\s+/g, ' ')} `;
  const p: Parsed = {};
  if (/\b(tournament|tournoi|torneo|bisbee|derby)\b/.test(t)) p.handoff = 'tournament';
  else if (/\b(custom|sur mesure|personnalise|a la medida|personalizad[oa]|overnight|multi ?day|plusieurs jours|varios dias|wedding|mariage|boda)\b/.test(t)) p.handoff = 'custom';
  else if (/\b(human|real person|talk to someone|speak to someone|humain|parler a quelqu'un|une vraie personne|persona real|hablar con alguien|asesor)\b/.test(t)) p.handoff = 'human';
  else if (/\b(today|tonight|aujourd'hui|ce soir|hoy|esta tarde|ahorita)\b/.test(t)) p.handoff = 'today';
  const ref = text.match(/\bEFC-[A-Z0-9]{6}\b/i); if (ref) p.status = ref[0].toUpperCase();
  for (const [k, re] of BYPASS) if (re.test(t)) { p.bypass = k; break; }
  if (/\b(tomorrow|tonight|today|demain|ce soir|aujourd'hui|cette nuit|manana|hoy|esta noche|ahorita)\b/.test(t) && !/\b(day after tomorrow|apres-demain|apres demain|pasado manana)\b/.test(t)) p.mentionsSoon = true;
  if (/\b(price|prices|cost|how much|prix|tarif|tarifs|combien|coute|cout|precio|precios|cuanto|cuesta|tarifa)\b/.test(t)) p.wantsPrice = true;
  if (/\b(book|available|availability|free|reserve|disponible|disponibilite|dispo|reserver|libre|reservar|disponibilidad)\b/.test(t)) p.wantsBooking = true;
  const b = t.match(/\b(?:boat|bateau|bote|barco|lancha)\s*(?:#|n[o°º]\s*|number\s*|numero\s*)?(\d{1,2})\b/) || t.match(/#\s?(\d{1,2})\b/)
    || ((p.wantsPrice || p.wantsBooking) ? t.match(/\b(?:the|le|la|el)\s+(\d{1,2})\s*$/) : null);
  if (b && +b[1] >= 1 && +b[1] <= 10) p.boat = +b[1];
  if (/\b(full ?day|whole day|journee (complete|entiere)|toute la journee|dia completo|todo el dia)\b/.test(t)) p.hours = 8;
  else if (/\b(3 ?\/ ?4|three ?quarters?|trois ?quarts?|tres ?cuartos?|half ?day|demi ?journee|medio dia)\b/.test(t)) p.hours = 6;
  const h = t.match(new RegExp(`\\b${N}\\s*(?:h|hr|hrs|hours?|heures?|horas?)\\b`));
  if (h) { const n = num(h[1]); if (n === 6 || n === 8) p.hours = n; }
  const pp = t.match(new RegExp(`\\b${N}\\s*(?:people|persons?|pax|guests?|adults?|anglers?|fishermen|of us|personnes?|adultes?|pecheurs?|amis|personas?|adultos?|pescadores?|amigos)\\b`))
    || t.match(new RegExp(`\\b(?:we are|we're|there are|party of|group of|on est|on sera|nous sommes|nous serons|somos|seremos|grupo de)\\s+${N}\\b`))
    || t.match(new RegExp(`\\b(?:for|pour|para)\\s+${N}\\b(?!\\s*(?:h|hr|hrs|hours?|heures?|horas?|am|pm)\\b)`));
  if (pp) { const n = num(pp[1]); if (n >= 1) { if (n > 10) p.handoff ??= 'big_group'; else p.people = n; } }
  let td = t; // the group size and duration are removed before reading the date ("we are 4, December 12" is the 12th)
  if (pp) td = td.replace(pp[0], ' ');
  if (h) td = td.replace(h[0], ' ');
  if (p.people == null && /\b(my (wife|husband|partner) and i|me and my (wife|husband|son|daughter|friend)|ma femme et moi|mon mari et moi|mi esposa y yo|mi esposo y yo)\b/.test(t)) p.people = 2;
  const iso = td.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  const dm = td.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th|er)?\\s+(?:de\\s+)?(${MON})\\b(?:\\s+(?:de\\s+)?(20\\d{2}))?`));
  const md = td.match(new RegExp(`\\b(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:\\s+(20\\d{2}))?`));
  const nn = td.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?\b/);
  const rel = td.match(/\b(day after tomorrow|apres-demain|apres demain|pasado manana|tomorrow|demain)\b/) || (/\bmanana\b/.test(td) && !/\b(la|por la|de la|en la|cada)\s+manana\b/.test(td) ? ['manana', 'manana'] : null);
  const wd = td.match(new RegExp(`\\b(next|prochain|proximo)?\\s*(${DOWRE})\\b\\s*(prochain|next|que viene|proximo|qui vient)?`));
  let date = '';
  if (iso) date = isDate(`${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}`) ? `${iso[1]}-${pad(+iso[2])}-${pad(+iso[3])}` : '';
  else if (dm) date = nextOf(today, MONTHS[dm[2]], +dm[1], dm[3] ? +dm[3] : undefined);
  else if (md) date = nextOf(today, MONTHS[md[1]], +md[2], md[3] ? +md[3] : undefined);
  else if (nn && !/^3\/4$/.test(nn[0])) {
    const a = +nn[1], c = +nn[2], y = nn[3] ? +nn[3] : undefined;
    const dmY = a <= 31 && c <= 12 ? nextOf(today, c, a, y) : ''; // day/month
    const mdY = a <= 12 && c <= 31 ? nextOf(today, a, c, y) : ''; // month/day
    if (dmY && mdY && dmY !== mdY) p.choices = [dmY, mdY].sort(); else date = dmY || mdY;
  } else if (rel) date = addDays(today, /after|apres|pasado/.test(rel[1]) ? 2 : 1);
  // "2nd Saturday of December", "Friday after next", "samedi en huit"…: too subtle for the rules → left to the AI
  else if (wd && new RegExp(`\\b(\\d+(st|nd|rd|th|eme|e)|first|second|third|fourth|last|premier|deuxieme|troisieme|dernier|primer|segundo|tercer|ultimo|after next|en huit|en quinze|dans \\w+ semaines?|in \\w+ weeks?|of (${MON})|de (${MON})|(${MON}))\\b`).test(td)) { /* AI */ }
  else if (wd) {
    const cur = new Date(`${today}T12:00:00Z`).getUTCDay(); let diff = (DOW[wd[2]] - cur + 7) % 7; if (diff === 0) diff = 7;
    const first = addDays(today, diff);
    if ((wd[1] || wd[3]) && diff <= 3) p.choices = [first, addDays(first, 7)]; else date = first;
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
  const instructions = `Extract a fishing-charter booking request. Today is ${today} (Los Cabos). Reply with ONE minified JSON object only, keys:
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
const L = (en: string, fr: string, es: string): Record<Lang, string> => ({ en, fr, es });
const fmtDate = (d: string) => ({
  en: new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
  fr: new Date(`${d}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  es: new Date(`${d}T12:00:00Z`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
});
const usd = (n: number) => `$${n.toLocaleString('en-US')} USD`;
const bookLink = (boat: string | null, c: Ctx) => '/book-now?' + new URLSearchParams({ ...(boat ? { boat } : {}), ...(c.date ? { date: c.date } : {}), ...(c.hours ? { hours: String(c.hours) } : {}), ...(c.people ? { people: String(c.people) } : {}) });
const boatAct = (b: { id: string; number: number; capacity: number }, c: Ctx): Act => ({ type: 'book', url: bookLink(b.id, c), label: L(`Book Boat #${b.number} (up to ${Math.min(b.capacity, 10)})`, `Réserver le bateau #${b.number} (jusqu'à ${Math.min(b.capacity, 10)})`, `Reservar el bote #${b.number} (hasta ${Math.min(b.capacity, 10)})`) });
// 2026-12-01: the team is reached through the contact form (no public WhatsApp, never a number in the chat)
const WA: Act = { type: 'link', url: '/contact', label: L('📝 Contact form', '📝 Formulaire de contact', '📝 Formulario de contacto') };
/** Exact owner wording (§4) + its FR/ES versions; today = same rule, other wording. */
const LATE_TOMORROW = L(CUTOFF_MSG,
  'Les réservations pour demain sont maintenant fermées. Notre heure limite quotidienne de réservation est 15 h 00, heure locale de Los Cabos. Veuillez choisir le jour suivant ou une autre date disponible. Au plaisir de vous emmener pêcher !',
  'Las reservas para mañana ya están cerradas. Nuestro horario límite diario de reserva es a las 3:00 PM, hora local de Los Cabos. Por favor elige el día siguiente u otra fecha disponible. ¡Esperamos llevarte a pescar!');
const LATE_TODAY = L('Bookings for today are closed: bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. Please select another available date. We look forward to taking you fishing!',
  'Les réservations pour aujourd\'hui sont fermées : les réservations ferment à 15 h 00 (heure locale de Los Cabos) la veille de votre sortie de pêche. Veuillez choisir une autre date disponible. Au plaisir de vous emmener pêcher !',
  'Las reservas para hoy están cerradas: las reservas cierran a las 3:00 PM (hora local de Los Cabos) el día anterior a tu viaje de pesca. Por favor elige otra fecha disponible. ¡Esperamos llevarte a pescar!');
const NO_BYPASS = L('All bookings are made online, by every guest, with the same rules: we cannot make exceptions, arrange a booking by phone or WhatsApp, pass a message to the owner or the captain, share personal phone numbers, or take a payment outside the booking page.',
  'Toutes les réservations se font en ligne, pour tous les clients, avec les mêmes règles : nous ne pouvons pas faire d\'exception, organiser une réservation par téléphone ou WhatsApp, transmettre un message au propriétaire ou au capitaine, communiquer de numéro personnel, ni accepter un paiement en dehors de la page de réservation.',
  'Todas las reservas se hacen en línea, para todos los clientes, con las mismas reglas: no podemos hacer excepciones, organizar una reserva por teléfono o WhatsApp, pasar un mensaje al dueño o al capitán, compartir números personales ni aceptar un pago fuera de la página de reservas.');
const tierTxt = (id: string) => { const n = tier(id); return n ? '$'.repeat(n) : ''; };

function join(parts: Record<Lang, string>[]): Record<Lang, string> {
  return { en: parts.map((x) => x.en).join('\n\n'), fr: parts.map((x) => x.fr).join('\n\n'), es: parts.map((x) => x.es).join('\n\n') };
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
  const text = free
    ? L(`📅 ${F.en} is open for booking${pref && prefOk ? ` on Boat #${pref.number}` : ''}.`, `📅 Le ${F.fr} est ouvert à la réservation${pref && prefOk ? ` sur le bateau #${pref.number}` : ''}.`, `📅 El ${F.es} está abierto para reservar${pref && prefOk ? ` en el bote #${pref.number}` : ''}.`)
    : L(`📅 Next available dates:\n${dates.map((x) => '• ' + fmtDate(x).en).join('\n')}`, `📅 Prochaines dates disponibles :\n${dates.map((x) => '• ' + fmtDate(x).fr).join('\n')}`, `📅 Próximas fechas disponibles:\n${dates.map((x) => '• ' + fmtDate(x).es).join('\n')}`);
  const actions: Act[] = dates.map((x) => ({ type: 'book', url: bookLink(boatId, { ...c, date: x }), label: L(`📅 ${fmtDate(x).en}`, `📅 ${fmtDate(x).fr}`, `📅 ${fmtDate(x).es}`) }));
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
    return out(join(parts), offer ? offer.actions : [{ type: 'book', url: '/book-now', label: L('📅 Open the booking calendar', '📅 Ouvrir le calendrier de réservation', '📅 Abrir el calendario de reservas') }]);
  }

  // hand-offs: the team answers through the contact form (2026-12-01: no public WhatsApp)
  if (p.handoff === 'tournament' || p.handoff === 'custom') return out(L('🏆 Tournaments and custom trips are arranged with our team: send your request with the contact form.', '🏆 Les tournois et sorties sur mesure s\'organisent avec notre équipe : envoyez votre demande avec le formulaire de contact.', '🏆 Los torneos y viajes a la medida se organizan con nuestro equipo: envía tu solicitud con el formulario de contacto.'), [WA]);
  if (p.handoff === 'big_group') return out(L('👥 Our boats take up to 10 people each. For a larger group our team can combine boats — send your request with the contact form.', '👥 Nos bateaux prennent jusqu\'à 10 personnes chacun. Pour un groupe plus grand, notre équipe peut combiner plusieurs bateaux — envoyez votre demande avec le formulaire de contact.', '👥 Nuestros botes llevan hasta 10 personas cada uno. Para un grupo más grande, nuestro equipo puede combinar botes — envía tu solicitud con el formulario de contacto.'), [WA]);
  if (p.handoff === 'human') return out(L('🙋 Of course — our team answers every message sent with the contact form.', '🙋 Bien sûr — notre équipe répond à chaque message envoyé avec le formulaire de contact.', '🙋 Claro — nuestro equipo responde cada mensaje enviado con el formulario de contacto.'), [WA]);
  if (p.status) return out(L(`🔒 For your privacy, booking ${p.status} is shown only through the private link in your booking email ("View your booking"). Can't find it? Reply to your booking email or use the contact form.`, `🔒 Pour votre confidentialité, la réservation ${p.status} n'est visible que par le lien privé de votre email de réservation (« View your booking »). Introuvable ? Répondez à votre email de réservation ou utilisez le formulaire de contact.`, `🔒 Por tu privacidad, la reserva ${p.status} solo se muestra con el enlace privado de tu correo de reserva ("View your booking"). ¿No lo encuentras? Responde a tu correo de reserva o usa el formulario de contacto.`), [WA]);
  if (p.choices) {
    const [a, b] = p.choices.map(fmtDate);
    return out(L(`📅 Just to be sure: do you mean ${a.en} or ${b.en}? Write the date with the month (e.g. "14 December").`, `📅 Pour être sûr : vous parlez du ${a.fr} ou du ${b.fr} ? Écrivez la date avec le mois (ex. « 14 décembre »).`, `📅 Para estar seguros: ¿te refieres al ${a.es} o al ${b.es}? Escribe la fecha con el mes (ej. "14 de diciembre").`));
  }
  if (p.pastDate) return out(L('📅 That date has already passed — which date would you like?', '📅 Cette date est déjà passée — quelle date souhaitez-vous ?', '📅 Esa fecha ya pasó — ¿qué fecha te gustaría?'));
  if (!understood(p) && !p.wantsPrice && !p.wantsBooking) return null; // nothing concrete: the chat keeps its own answer
  if (!(p.date || p.hours || p.people || p.boat || c.date || c.boat)) return null; // general price/booking question: the chat's own answer (from $350 / steps)
  if (p.wantsPrice && !c.date) return null; // "how much for 4 people?" → the chat's own price answer (From $350 / From $600, Book Now)

  const list = (await loadBoats(d)).filter((b) => b.active);
  const pref = c.boat ? list.find((b) => b.number === c.boat) : undefined;
  if (c.boat && !pref) return out(L(`🚤 Boat #${c.boat} cannot be booked online. Our boats are #1 to #10 — see them all on the boats page.`, `🚤 Le bateau #${c.boat} n'est pas réservable en ligne. Nos bateaux vont du #1 au #10 — voyez-les sur la page des bateaux.`, `🚤 El bote #${c.boat} no se puede reservar en línea. Nuestros botes van del #1 al #10 — míralos en la página de botes.`), [{ type: 'link', url: '/fishing-boats', label: L('🚤 See the boats', '🚤 Voir les bateaux', '🚤 Ver los botes') }]);
  if (pref && c.hours && !durationsOf(pref).includes(c.hours)) { const only = durationsOf(pref).join(' / '); return out(L(`🚤 Boat #${pref.number} offers ${only}-hour trips only.`, `🚤 Le bateau #${pref.number} propose uniquement des sorties de ${only} h.`, `🚤 El bote #${pref.number} solo ofrece viajes de ${only} horas.`)); }
  if (pref && c.people && c.people > Math.min(pref.capacity, 10)) { c.boat = undefined; return out(L(`👥 Boat #${pref.number} takes up to ${Math.min(pref.capacity, 10)} people. Tell me the date and duration and I'll find a boat for ${c.people}.`, `👥 Le bateau #${pref.number} prend jusqu'à ${Math.min(pref.capacity, 10)} personnes. Donnez-moi la date et la durée et je trouve un bateau pour ${c.people}.`, `👥 El bote #${pref.number} lleva hasta ${Math.min(pref.capacity, 10)} personas. Dime la fecha y la duración y busco un bote para ${c.people}.`)); }

  // ask only what is missing (date and duration are needed to check the calendar)
  if (pref && !c.hours && durationsOf(pref).length === 1) c.hours = durationsOf(pref)[0];
  const miss: Record<Lang, string>[] = [];
  if (!c.date) miss.push(L('the date', 'la date', 'la fecha'));
  if (!c.hours) miss.push(L('6 or 8 hours', '6 ou 8 heures', '6 u 8 horas'));
  if (!c.people) miss.push(L('how many people', 'le nombre de personnes', 'cuántas personas'));
  if (!c.date || !c.hours) {
    const lst = (lg: Lang) => miss.map((m) => m[lg]).join(', ');
    return out(L(`🎣 Happy to check the calendar! Please tell me ${lst('en')}.`, `🎣 Avec plaisir, je regarde le calendrier ! Dites-moi ${lst('fr')}.`, `🎣 ¡Con gusto reviso el calendario! Dime ${lst('es')}.`));
  }

  let o;
  try { o = await findOptions(d, { date: c.date, hours: c.hours, people: c.people ?? null, boat: pref?.id ?? null }); }
  catch (e) { console.log('assist options error', String(e).slice(0, 120)); return out(L('⚠️ I can\'t reach the booking calendar right now. Please open the booking calendar to see live availability.', '⚠️ Je n\'arrive pas à consulter le calendrier pour le moment. Ouvrez le calendrier de réservation pour voir les disponibilités en direct.', '⚠️ No puedo consultar el calendario en este momento. Abre el calendario de reservas para ver la disponibilidad en vivo.'), [{ type: 'book', url: bookLink(pref?.id ?? null, c), label: L('📅 Open the booking calendar', '📅 Ouvrir le calendrier de réservation', '📅 Abrir el calendario de reservas') }]); }
  const D = fmtDate(c.date), H = c.hours, P = c.people;
  // past the booking deadline (15:00 the day before; normally caught above) → same refusal + the first bookable date
  if (o.dateState === 'ok' && list.length && (await dayStates(d, (pref ?? list[0]).id, c.date, c.date))[c.date] === 'too_soon') {
    const late = c.date === addDays(localToday(), 1) ? LATE_TOMORROW : LATE_TODAY; delete c.date;
    const offer = await offerFrom(d, firstBookableDate(), c, pref ?? null);
    return out(join([late, ...(offer ? [offer.text] : [])]), offer ? offer.actions : [{ type: 'book', url: '/book-now', label: L('📅 Open the booking calendar', '📅 Ouvrir le calendrier de réservation', '📅 Abrir el calendario de reservas') }]);
  }
  const group = (lg: Lang) => (P ? { en: `, ${P} ${P > 1 ? 'people' : 'person'}`, fr: `, ${P} personne${P > 1 ? 's' : ''}`, es: `, ${P} persona${P > 1 ? 's' : ''}` }[lg] : '');
  if (o.dateState !== 'ok') return out(L(`📅 ${D.en} cannot be booked online (bookings are open up to 12 months ahead and close at 3:00 PM Los Cabos time the day before the trip).`, `📅 Le ${D.fr} n'est pas réservable en ligne (réservations ouvertes jusqu'à 12 mois à l'avance, fermées à 15 h, heure de Los Cabos, la veille de la sortie).`, `📅 El ${D.es} no se puede reservar en línea (reservas abiertas hasta 12 meses antes, cierran a las 3:00 PM hora de Los Cabos el día anterior al viaje).`), [{ type: 'book', url: '/book-now', label: L('📅 Open the booking calendar', '📅 Ouvrir le calendrier de réservation', '📅 Abrir el calendario de reservas') }]);

  // the boat asked for is free → its exact price (same rule as SHOW MY PRICE: boat + duration + date chosen; same anti-scraping limits)
  if (pref && o.preferred?.available) {
    const total = priceOf(pref, H);
    const showPrice = total != null && (await rateLimit(d, `quote:h:${ip}`, 40, 3600)) && (await rateLimit(d, `quote:d:${ip}`, 120, 86400));
    const pr = showPrice ? L(`Total charter price: **${usd(total!)}** — deposit ${usd(pref.deposit_usd)} online, balance ${usd(total! - pref.deposit_usd)} in cash on the day.`, `Prix total de la sortie : **${usd(total!)}** — acompte ${usd(pref.deposit_usd)} en ligne, solde ${usd(total! - pref.deposit_usd)} en espèces le jour même.`, `Precio total del viaje: **${usd(total!)}** — depósito ${usd(pref.deposit_usd)} en línea, saldo ${usd(total! - pref.deposit_usd)} en efectivo el día del viaje.`)
      : L('Tap the button to see your price.', 'Touchez le bouton pour voir votre prix.', 'Toca el botón para ver tu precio.');
    return out(join([L(`✅ Boat #${pref.number} (${pref.size_ft} ft, up to ${Math.min(pref.capacity, 10)} people) is available on ${D.en} for ${H === 8 ? "an" : "a"} ${H}-hour trip${group("en")}.`, `✅ Le bateau #${pref.number} (${pref.size_ft} ft, jusqu'à ${Math.min(pref.capacity, 10)} personnes) est disponible le ${D.fr} pour une sortie de ${H} h${group('fr')}.`, `✅ El bote #${pref.number} (${pref.size_ft} ft, hasta ${Math.min(pref.capacity, 10)} personas) está disponible el ${D.es} para un viaje de ${H} horas${group('es')}.`),
      pr, L('Nothing is reserved yet: your booking is confirmed only once your deposit has been received and verified — the booking form takes you through it.', 'Rien n\'est encore réservé : votre réservation n\'est confirmée qu\'une fois l\'acompte reçu et vérifié — le formulaire de réservation vous guide.', 'Aún no hay nada reservado: tu reserva se confirma solo cuando el depósito se ha recibido y verificado — el formulario de reserva te guía.')]), [boatAct({ id: pref.id, number: pref.number, capacity: pref.capacity }, c), WA]);
  }
  const head = pref ? L(`❌ Boat #${pref.number} is not available online on ${D.en} for ${H} hours${!o.preferred?.fits && P ? ` (it takes up to ${Math.min(pref.capacity, 10)} people)` : ''}.`, `❌ Le bateau #${pref.number} n'est pas disponible en ligne le ${D.fr} pour ${H} h${!o.preferred?.fits && P ? ` (il prend jusqu'à ${Math.min(pref.capacity, 10)} personnes)` : ''}.`, `❌ El bote #${pref.number} no está disponible en línea el ${D.es} por ${H} horas${!o.preferred?.fits && P ? ` (lleva hasta ${Math.min(pref.capacity, 10)} personas)` : ''}.`) : null;
  const others = o.boats.filter((x) => x.id !== pref?.id);
  if (others.length) {
    // recommendation: the boats that fit the group, closest size first (a 4-person group is not sent to the 10-person boat first)
    const pick = [...others].sort((a, b) => (P ? Math.min(a.capacity, 10) - Math.min(b.capacity, 10) : 0) || tier(a.id) - tier(b.id) || a.number - b.number).slice(0, 4);
    const lines = (lg: Lang) => pick.map((x) => `• ${lg === 'en' ? 'Boat' : lg === 'fr' ? 'Bateau' : 'Bote'} #${x.number} — ${x.sizeFt} ft, ${lg === 'en' ? 'up to' : lg === 'fr' ? 'jusqu\'à' : 'hasta'} ${Math.min(x.capacity, 10)} ${tierTxt(x.id)}`).join('\n');
    return out(join([...(head ? [head] : []), L(`🚤 Available on ${D.en}, ${H} hours${group('en')}:\n${lines('en')}`, `🚤 Disponibles le ${D.fr}, ${H} h${group('fr')} :\n${lines('fr')}`, `🚤 Disponibles el ${D.es}, ${H} horas${group('es')}:\n${lines('es')}`),
      P ? L('Tap a boat to see its price and book.', 'Touchez un bateau pour voir son prix et réserver.', 'Toca un bote para ver su precio y reservar.') : L('How many people will be aboard? I\'ll pick the right size.', 'Combien de personnes à bord ? Je vous indiquerai la bonne taille.', '¿Cuántas personas a bordo? Te diré el tamaño adecuado.')]), [...pick.map((x) => boatAct(x, c)), WA]);
  }
  if (o.nextDates.length) {
    const forBoat = o.nextDatesFor ? list.find((x) => x.id === o.nextDatesFor) : null;
    const lines = (lg: Lang) => o.nextDates.map((x) => `• ${fmtDate(x)[lg]}`).join('\n');
    return out(join([...(head ? [head] : []), L(`No boat is available online on ${D.en} for this request. Next available dates${forBoat ? ` for Boat #${forBoat.number}` : ''}:\n${lines('en')}`, `Aucun bateau n'est disponible en ligne le ${D.fr} pour cette demande. Prochaines dates disponibles${forBoat ? ` pour le bateau #${forBoat.number}` : ''} :\n${lines('fr')}`, `Ningún bote está disponible en línea el ${D.es} para esta solicitud. Próximas fechas disponibles${forBoat ? ` para el bote #${forBoat.number}` : ''}:\n${lines('es')}`)]),
      [...o.nextDates.slice(0, 3).map((x): Act => ({ type: 'book', url: bookLink(forBoat?.id ?? null, { ...c, date: x }), label: fmtDate(x) })), WA]);
  }
  return out(join([...(head ? [head] : []), L(`No boat is available online on ${D.en} for this request. Our team may still find a solution — send your request with the contact form.`, `Aucun bateau n'est disponible en ligne le ${D.fr} pour cette demande. Notre équipe peut encore trouver une solution — envoyez votre demande avec le formulaire de contact.`, `Ningún bote está disponible en línea el ${D.es} para esta solicitud. Nuestro equipo aún puede encontrar una solución — envía tu solicitud con el formulario de contacto.`)]), [WA]);
}

/** POST /api/chat/assist {text, ctx} → {ok, reply} | {ok:false} (the chat then keeps its own answer). */
export async function apiAssist(request: Request, env: BEnv) {
  // Fort Knox 2026-12-13: only our own pages may call the assistant (browsers always send Origin on a POST)
  const o = request.headers.get('origin');
  if (!o || new URL(o).host !== new URL(request.url).host) return json({ ok: false, error: 'Forbidden' }, 403);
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
