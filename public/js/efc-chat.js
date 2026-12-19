/* Exotic Fish Cabo chat assistant — original fish-cabo.com assistant (same look, same flows), audited 2026-11-04.
   Changes vs the original are listed in CHATBOT-WHATSAPP-FINAL-AUDIT.md. Original kept in git history (see rollback). */
(function () {
'use strict';

// ============================================
// CONFIGURATION — 2026-12-01 (owner): no public WhatsApp and no owner number anywhere in the chat; the team is
// reached through the contact form. Bookings close at 3:00 PM (Los Cabos time) the day before the trip — enforced by
// the server (/api/booking/*, worker/booking/assist.ts); the rules below are only the offline fallback wording.
// ============================================
const REVIEWS_URL = "https://g.page/r/CVkU9WoXqp_DEBM";
const MAX_INPUT = 500;

// ============================================
// MULTILINGUAL KNOWLEDGE BASE (facts aligned with the website: /fishing-charters, /fishing-boats, /cabo-fishing-faq, /contact, /terms-conditions)
// ============================================
const I18N = {
  fr: {
    welcome: `👋 Bonjour ! Bienvenue chez **Exotic Fish Cabo** !\n\nJe suis votre assistant pour planifier votre journée de pêche à San José del Cabo. 🎣\n\nQue puis-je faire pour vous ?`,
    placeholder: "Posez votre question...",
    inputLabel: "Votre message",
    sendLabel: "Envoyer",
    closeLabel: "Fermer le chat",
    windowLabel: "Assistant de pêche Exotic Fish Cabo",
    online: "🎣 Assistant de pêche • En ligne",
    bookLabel: "Réserver maintenant",
    packagesLabel: "Nos forfaits",
    seasonsLabel: "Poissons & Saisons",
    calendarLabel: "Calendrier de pêche",
    boatsLabel: "Voir les bateaux",
    termsLabel: "Conditions générales",
    reviewsLabel: "Avis Google",
    whatsappLabel: "Formulaire de contact",
    youSaid: "Vous",
    unknown1: `🤔 Je ne suis pas sûr de comprendre. Essayez :\n\n• "Quels sont les prix ?"\n• "Quels poissons en ce moment ?"\n• "C'est bon pour les débutants ?"\n• "Comment réserver ?"`,
    unknown2: `🤔 Je n'ai pas la réponse précise dans ma base de connaissances.\n\nLaissez-moi vous mettre en contact avec notre équipe :`,
    tooLong: "✂️ Message un peu long : je n'ai gardé que les 500 premiers caractères.",
    thanks: `🙏 De rien !\n\nN'oubliez pas : la pêche à Los Cabos se pratique **toute l'année**. Réservez tôt en haute saison ! 🎣`,
    priceTitle: "💰 Nos forfaits privés",
    halfDay: "🕕 3/4 de journée (6 h) — À partir de 350 USD par bateau (1-2 personnes, bateaux sélectionnés)",
    halfDayDesc: "Pêche côtière, intermédiaire ou au large selon les conditions — idéal pour familles et débutants",
    fullDay: "🕗 Journée complète (8 h) — À partir de 600 USD par bateau",
    fullDayDesc: "Plus de temps au large pour les espèces pélagiques",
    priceNote: "Le prix final dépend du bateau et de la durée (prix par bateau, pas par personne).",
    privateNote: "Tous nos charters sont 100 % privés",
    included: "Capitaine et équipage, cannes, moulinets et matériel de base inclus",
    fishTitle: "🐟 Nos cibles principales",
    marlin: "Marlin — Action forte en haute saison",
    tuna: "Thon & Dorado — Excellents quand les conditions sont réunies",
    wahoo: "Wahoo — Frappes puissantes en saison",
    rooster: "Roosterfish — Pêche côtière à vue, très excitante",
    grouper: "Mérou & autres espèces de fond",
    calendarHint: "Consultez notre calendrier de pêche sur le site ! Aucune prise n'est garantie.",
    seasonTitle: "📆 Pêche toute l'année !",
    seasonText: "Chaque saison a ses stars. Les courants et les bancs (Gordo Banks, Iman Bank) créent de belles opportunités selon les conditions.",
    boatTitle: "🚤 Notre sélection de bateaux",
    boatDesc: "10 bateaux privés, de 1 à 10 personnes selon le bateau : pangas, center consoles, catamarans et sportfishers.",
    boatFeat1: "Le prix varie selon le bateau et la durée ; votre groupe détermine les bateaux possibles",
    boatFeat2: "Ombre, sièges et toilettes selon le bateau",
    boatFeat3: "Capitaine et équipage locaux expérimentés",
    boatFeat4: "Nous vous aidons à choisir le bateau adapté",
    familyTitle: "👨‍👩‍👧‍👦 Familles et débutants bienvenus !",
    familyDesc: "Aucune expérience nécessaire : l'équipage explique le matériel et les techniques. Le 3/4 de journée (6 h) est souvent le meilleur choix avec des enfants. Indiquez-nous leur âge pour vérifier le bateau et l'équipement de sécurité.",
    locationTitle: "📍 Puerto Los Cabos Marina",
    locationDesc: "Tous nos départs se font de la marina Puerto Los Cabos, à San José del Cabo — pas de la marina de Cabo San Lucas. Départ habituel vers 6h30. Les clients logés à Cabo San Lucas sont les bienvenus.",
    includedTitle: "✅ Inclus dans tous les charters",
    includedList: "• Capitaine et équipage locaux\n• Cannes, moulinets et matériel de base\n• Eau en bouteille et sodas\n• Bateau privé pour votre groupe",
    notIncludedTitle: "❓ Selon le charter (à confirmer avant de réserver)",
    notIncludedList: "• Licence de pêche\n• Appâts vivants\n• Nourriture\n• Autres boissons (alcool, etc.)\n• Nettoyage du poisson\n• Pourboire de l'équipage : 10-20 % est d'usage",
    bookingTitle: "📅 Pour réserver",
    bookingSteps: "1️⃣ Choisissez votre bateau (#1 à #10)\n2️⃣ 3/4 de journée (6 h) ou journée complète (8 h) — bateau #1 : 6 h uniquement\n3️⃣ Choisissez votre date\n4️⃣ Touchez SHOW MY PRICE pour voir votre prix, puis payez l'acompte en ligne (carte via Stripe — Apple Pay, Google Pay — ou Wise sans frais de carte, prix plus bas), ou écrivez-nous",
    paypalYes: "Le paiement PayPal est actuellement indisponible. Dans le formulaire de réservation officiel, vous pouvez payer l'acompte par carte via Stripe (Apple Pay, Google Pay) ou par Wise (sans frais de carte, prix plus bas).",
    paymentTitle: "💳 Paiement de l'acompte",
    balanceTitle: "💵 Solde restant",
    balanceNote: "💵 Votre acompte réserve votre sortie de pêche. Le solde restant se paie en espèces, directement à votre capitaine, le jour de votre sortie — il n'y a pas de distributeur à la marina, prévoyez donc suffisamment d'espèces. Merci de ne pas envoyer de paiement supplémentaire par Wise, Stripe ou virement bancaire sans notre accord écrit préalable.", // owner rule 2026-12-14: balance in cash to the captain, never another way
    paymentDesc: "Réservation en ligne (Réserver maintenant) : acompte par carte via Stripe (Apple Pay, Google Pay) ou Wise (sans frais de carte, prix plus bas). Le paiement PayPal est actuellement indisponible.",
    cancelTitle: "📄 Annulation",
    cancelDesc: "Selon nos conditions générales, l'acompte n'est pas remboursé (annulation de votre part, absence, mauvaise pêche), sauf pendant le délai légal de rétractation pour les sorties réservées plus de 10 jours ouvrables à l'avance.\n🌦️ Mauvais temps ou port fermé : votre sortie est reportée ; si le report est impossible, vous recevez un bon pour votre prochaine visite.",
    reviewsTitle: "⭐ Avis clients",
    reviewsDesc: "Lisez les avis de nos clients sur Google et Tripadvisor.",
    contactTitle: "💬 Nous contacter",
    contactDesc: "Notre équipe répond à chaque message envoyé avec notre formulaire de contact. Les réservations se font uniquement en ligne (Réserver maintenant).",
    lateText: "⏱️ Les réservations ferment à 15 h 00 (heure locale de Los Cabos) la veille de votre sortie de pêche. Toutes les réservations se font en ligne, avec les mêmes règles pour tous : nous ne pouvons pas faire d'exception, organiser une réservation par téléphone ou WhatsApp, transmettre un message au propriétaire ou au capitaine, ni communiquer de numéro personnel. Choisissez une date disponible dans le calendrier :",
    contactFormLabel: "Formulaire de contact",
    hello: `👋 Bonjour ! Je suis l'assistant d'**Exotic Fish Cabo**. Comment puis-je vous aider ?\n\n• 💰 Prix et forfaits\n• 🐟 Poissons et saisons\n• 🚤 Bateaux\n• 👨‍👩‍👧‍👦 Familles et débutants\n• 📅 Réservations`,
    wa: { intro: "Bonjour Exotic Fish Cabo ! J'ai une question depuis votre site web.", question: "Ma question", charter: "Charter", date: "Date", guests: "Personnes", general: "Je voudrais des informations sur vos charters de pêche.", h6: "3/4 de journée (6 h)", h8: "Journée complète (8 h)" },
    sep: " :"
  },

  en: {
    welcome: `👋 Hi! Welcome to **Exotic Fish Cabo**!\n\nI'm your assistant to help plan your fishing day in San José del Cabo. 🎣\n\nWhat can I do for you?`,
    placeholder: "Ask your question...",
    inputLabel: "Your message",
    sendLabel: "Send",
    closeLabel: "Close chat",
    windowLabel: "Exotic Fish Cabo fishing assistant",
    online: "🎣 Fishing Assistant • Online",
    bookLabel: "Book Now",
    packagesLabel: "Our Packages",
    seasonsLabel: "Fish & Seasons",
    calendarLabel: "Fishing Calendar",
    boatsLabel: "See the boats",
    termsLabel: "Terms & Conditions",
    reviewsLabel: "Google reviews",
    whatsappLabel: "Contact form",
    youSaid: "You",
    unknown1: `🤔 I'm not sure I understand. Try asking:\n\n• "What are the prices?"\n• "What fish are biting now?"\n• "Is it good for beginners?"\n• "How do I book?"`,
    unknown2: `🤔 I don't have the exact answer in my knowledge base.\n\nLet me connect you directly with our team:`,
    tooLong: "✂️ That message was long: I kept the first 500 characters.",
    thanks: `🙏 You're welcome!\n\nRemember: fishing in Los Cabos is **year-round**. Book early for peak season! 🎣`,
    priceTitle: "💰 Our Private Packages",
    halfDay: "🕕 3/4 Day (6 hours) — From 350 USD per boat (1-2 guests, selected boats)",
    halfDayDesc: "Inshore, midshore or offshore depending on conditions — great for families and beginners",
    fullDay: "🕗 Full Day (8 hours) — From 600 USD per boat",
    fullDayDesc: "More time offshore for pelagic species",
    priceNote: "Final price depends on the boat and trip duration (priced per boat, not per person).",
    privateNote: "All our charters are 100% private",
    included: "Captain & crew, rods, reels and basic tackle included",
    fishTitle: "🐟 Our Main Targets",
    marlin: "Marlin — Strong action in peak season",
    tuna: "Tuna & Dorado — Excellent when conditions align",
    wahoo: "Wahoo — Powerful strikes in season",
    rooster: "Roosterfish — Exciting inshore sight-fishing",
    grouper: "Grouper & other bottom species",
    calendarHint: "Check our Fishing Calendar on the website! No catch is ever guaranteed.",
    seasonTitle: "📆 Fishing all year round!",
    seasonText: "Every season has its stars. Currents and banks (Gordo Banks, Iman Bank) create great opportunities when conditions allow.",
    boatTitle: "🚤 Our Boat Selection",
    boatDesc: "10 private boats for 1 to 10 guests depending on the boat: pangas, center consoles, catamarans and sportfishers.",
    boatFeat1: "Price varies by boat and trip length; your group size decides which boats fit",
    boatFeat2: "Shade, seating and restroom depending on the boat",
    boatFeat3: "Experienced local captain and crew",
    boatFeat4: "We help you choose the right boat",
    familyTitle: "👨‍👩‍👧‍👦 Families & beginners welcome!",
    familyDesc: "No experience needed: the crew explains the gear and techniques. The 3/4 day (6 hours) is often the best choice with children. Tell us their ages so we can confirm the boat and safety equipment.",
    locationTitle: "📍 Puerto Los Cabos Marina",
    locationDesc: "All our trips depart from Puerto Los Cabos Marina in San José del Cabo — not from Cabo San Lucas Marina. Usual departure around 6:30 AM. Guests staying in Cabo San Lucas are welcome.",
    includedTitle: "✅ Included in all charters",
    includedList: "• Local captain and crew\n• Rods, reels and basic tackle\n• Bottled water and soft drinks\n• A private boat for your group",
    notIncludedTitle: "❓ Varies by charter (confirm before booking)",
    notIncludedList: "• Fishing license\n• Live bait\n• Food\n• Other drinks (alcohol, etc.)\n• Fish cleaning\n• Crew tip: 10-20% is customary",
    bookingTitle: "📅 To book your charter",
    bookingSteps: "1️⃣ Choose your boat (#1 to #10)\n2️⃣ 3/4 day (6 hours) or full day (8 hours) — boat #1: 6 hours only\n3️⃣ Pick your date\n4️⃣ Tap SHOW MY PRICE to see your price, then pay the deposit online (card via Stripe — Apple Pay, Google Pay — or Wise with no card processing, lower price), or message us",
    paypalYes: "PayPal payments are currently unavailable. On the official booking form you can pay your deposit by card via Stripe (Apple Pay, Google Pay) or by Wise (no card processing, lower price).",
    paymentTitle: "💳 Deposit payment",
    balanceTitle: "💵 Remaining balance",
    balanceNote: "💵 Your deposit secures your fishing trip. The remaining balance is payable in cash directly to your captain on the day of your trip — there is no ATM at the marina, so please bring enough cash. Please do not send additional payments via Wise, Stripe or bank transfer without our prior written approval.", // owner rule 2026-12-14: balance in cash to the captain, never another way
    paymentDesc: "Online booking (Book Now): deposit by card via Stripe (Apple Pay, Google Pay) or Wise (no card processing, lower price). PayPal payments are currently unavailable.",
    cancelTitle: "📄 Cancellations",
    cancelDesc: "Under our Terms & Conditions, deposits are not refunded (cancellation by the guest, no-show, poor fishing), except during the legal withdrawal period for trips booked more than 10 business days ahead.\n🌦️ Bad weather or port closure: your trip is rescheduled; if rescheduling is not possible, you receive a voucher for your next visit.",
    reviewsTitle: "⭐ Guest reviews",
    reviewsDesc: "Read what our guests say on Google and Tripadvisor.",
    contactTitle: "💬 Contact us",
    contactDesc: "Our team answers every message sent with our contact form. Bookings are made online only (Book Now).",
    lateText: "⏱️ Bookings close at 3:00 PM (Los Cabos local time) the day before your fishing trip. All bookings are made online, with the same rules for every guest: we cannot make exceptions, arrange a booking by phone or WhatsApp, pass a message to the owner or the captain, or share personal phone numbers. Please pick an available date in the calendar:",
    contactFormLabel: "Contact form",
    hello: `👋 Hi! I'm **Exotic Fish Cabo**'s assistant. How can I help you?\n\n• 💰 Prices & packages\n• 🐟 Fish & seasons\n• 🚤 Boats\n• 👨‍👩‍👧‍👦 Families & beginners\n• 📅 Bookings`,
    wa: { intro: "Hello Exotic Fish Cabo! I have a question from your website.", question: "My question", charter: "Charter", date: "Date", guests: "Guests", general: "I would like information about your fishing charters.", h6: "3/4 day (6 hours)", h8: "Full day (8 hours)" },
    sep: ":"
  },

  es: {
    welcome: `👋 ¡Hola! ¡Bienvenido a **Exotic Fish Cabo**!\n\nSoy tu asistente para planificar tu día de pesca en San José del Cabo. 🎣\n\n¿En qué puedo ayudarte?`,
    placeholder: "Haz tu pregunta...",
    inputLabel: "Tu mensaje",
    sendLabel: "Enviar",
    closeLabel: "Cerrar el chat",
    windowLabel: "Asistente de pesca de Exotic Fish Cabo",
    online: "🎣 Asistente de pesca • En línea",
    bookLabel: "Reservar ahora",
    packagesLabel: "Nuestros paquetes",
    seasonsLabel: "Peces y temporadas",
    calendarLabel: "Calendario de pesca",
    boatsLabel: "Ver los botes",
    termsLabel: "Términos y condiciones",
    reviewsLabel: "Reseñas en Google",
    whatsappLabel: "Formulario de contacto",
    youSaid: "Tú",
    unknown1: `🤔 No estoy seguro de entender. Intenta:\n\n• "¿Cuáles son los precios?"\n• "¿Qué peces hay ahora?"\n• "¿Es bueno para principiantes?"\n• "¿Cómo reservo?"`,
    unknown2: `🤔 No tengo la respuesta exacta en mi base de conocimientos.\n\nDéjame conectarte directamente con nuestro equipo:`,
    tooLong: "✂️ Tu mensaje era largo: conservé los primeros 500 caracteres.",
    thanks: `🙏 ¡De nada!\n\nRecuerda: la pesca en Los Cabos es **todo el año**. ¡Reserva temprano en temporada alta! 🎣`,
    priceTitle: "💰 Nuestros paquetes privados",
    halfDay: "🕕 3/4 de día (6 horas) — Desde 350 USD por bote (1-2 personas, botes seleccionados)",
    halfDayDesc: "Pesca costera, media o de altura según las condiciones — ideal para familias y principiantes",
    fullDay: "🕗 Día completo (8 horas) — Desde 600 USD por bote",
    fullDayDesc: "Más tiempo mar adentro para especies pelágicas",
    priceNote: "El precio final depende del bote y la duración (precio por bote, no por persona).",
    privateNote: "Todos nuestros charters son 100% privados",
    included: "Capitán y tripulación, cañas, carretes y aparejos básicos incluidos",
    fishTitle: "🐟 Nuestros objetivos principales",
    marlin: "Marlín — Mucha acción en temporada alta",
    tuna: "Atún y Dorado — Excelentes cuando las condiciones se alinean",
    wahoo: "Wahoo — Ataques potentes en temporada",
    rooster: "Pez gallo (roosterfish) — Pesca costera a la vista, muy emocionante",
    grouper: "Mero y otras especies de fondo",
    calendarHint: "¡Consulta nuestro calendario de pesca en el sitio! Ninguna captura está garantizada.",
    seasonTitle: "📆 ¡Pesca todo el año!",
    seasonText: "Cada temporada tiene sus estrellas. Las corrientes y los bancos (Gordo Banks, Iman Bank) ofrecen grandes oportunidades según las condiciones.",
    boatTitle: "🚤 Nuestra selección de botes",
    boatDesc: "10 botes privados de 1 a 10 personas según el bote: pangas, center consoles, catamaranes y sportfishers.",
    boatFeat1: "El precio varía según el bote y la duración; tu grupo define qué botes son posibles",
    boatFeat2: "Sombra, asientos y baño según el bote",
    boatFeat3: "Capitán y tripulación locales con experiencia",
    boatFeat4: "Te ayudamos a elegir el bote adecuado",
    familyTitle: "👨‍👩‍👧‍👦 ¡Familias y principiantes bienvenidos!",
    familyDesc: "No se necesita experiencia: la tripulación explica el equipo y las técnicas. El 3/4 de día (6 horas) suele ser la mejor opción con niños. Indícanos sus edades para confirmar el bote y el equipo de seguridad.",
    locationTitle: "📍 Marina Puerto Los Cabos",
    locationDesc: "Todas nuestras salidas son desde la Marina Puerto Los Cabos, en San José del Cabo — no desde la marina de Cabo San Lucas. Salida habitual alrededor de las 6:30 AM. Si te hospedas en Cabo San Lucas, eres bienvenido.",
    includedTitle: "✅ Incluido en todos los charters",
    includedList: "• Capitán y tripulación locales\n• Cañas, carretes y aparejos básicos\n• Agua embotellada y refrescos\n• Bote privado para tu grupo",
    notIncludedTitle: "❓ Según el charter (confirmar antes de reservar)",
    notIncludedList: "• Licencia de pesca\n• Carnada viva\n• Comida\n• Otras bebidas (alcohol, etc.)\n• Limpieza del pescado\n• Propina para la tripulación: se acostumbra 10-20%",
    bookingTitle: "📅 Para reservar",
    bookingSteps: "1️⃣ Elige tu bote (#1 a #10)\n2️⃣ 3/4 de día (6 horas) o día completo (8 horas) — bote #1: solo 6 horas\n3️⃣ Elige tu fecha\n4️⃣ Toca SHOW MY PRICE para ver tu precio y paga el depósito en línea (tarjeta vía Stripe — Apple Pay, Google Pay — o Wise sin procesamiento de tarjeta, precio más bajo), o escríbenos",
    paypalYes: "El pago con PayPal no está disponible actualmente. En el formulario oficial de reserva puedes pagar el depósito con tarjeta vía Stripe (Apple Pay, Google Pay) o por Wise (sin procesamiento de tarjeta, precio más bajo).",
    paymentTitle: "💳 Pago del depósito",
    balanceTitle: "💵 Saldo restante",
    balanceNote: "💵 Tu depósito asegura tu viaje de pesca. El saldo restante se paga en efectivo, directamente a tu capitán, el día de tu viaje — no hay cajero automático en la marina, así que trae suficiente efectivo. Por favor no envíes pagos adicionales por Wise, Stripe o transferencia bancaria sin nuestra autorización previa por escrito.", // owner rule 2026-12-14: balance in cash to the captain, never another way
    paymentDesc: "Reserva en línea (Reservar ahora): depósito con tarjeta vía Stripe (Apple Pay, Google Pay) o Wise (sin procesamiento de tarjeta, precio más bajo). El pago con PayPal no está disponible actualmente.",
    cancelTitle: "📄 Cancelaciones",
    cancelDesc: "Según nuestros términos y condiciones, el depósito no se reembolsa (cancelación del cliente, no presentarse, mala pesca), salvo durante el plazo legal de revocación para salidas reservadas con más de 10 días hábiles de anticipación.\n🌦️ Mal tiempo o puerto cerrado: tu salida se reprograma; si no es posible reprogramarla, recibes un vale para tu próxima visita.",
    reviewsTitle: "⭐ Opiniones de clientes",
    reviewsDesc: "Lee lo que dicen nuestros clientes en Google y Tripadvisor.",
    contactTitle: "💬 Contáctanos",
    contactDesc: "Nuestro equipo responde cada mensaje enviado con nuestro formulario de contacto. Las reservas se hacen solo en línea (Reservar ahora).",
    lateText: "⏱️ Las reservas cierran a las 3:00 PM (hora local de Los Cabos) el día anterior a tu viaje de pesca. Todas las reservas se hacen en línea, con las mismas reglas para todos: no podemos hacer excepciones, organizar una reserva por teléfono o WhatsApp, pasar un mensaje al dueño o al capitán, ni compartir números personales. Elige una fecha disponible en el calendario:",
    contactFormLabel: "Formulario de contacto",
    hello: `👋 ¡Hola! Soy el asistente de **Exotic Fish Cabo**. ¿Cómo puedo ayudarte?\n\n• 💰 Precios y paquetes\n• 🐟 Peces y temporadas\n• 🚤 Botes\n• 👨‍👩‍👧‍👦 Familias y principiantes\n• 📅 Reservas`,
    wa: { intro: "¡Hola Exotic Fish Cabo! Tengo una pregunta desde su sitio web.", question: "Mi pregunta", charter: "Charter", date: "Fecha", guests: "Personas", general: "Me gustaría información sobre sus charters de pesca.", h6: "3/4 de día (6 horas)", h8: "Día completo (8 horas)" },
    sep: ":"
  }
};

// PUBLIC LAUNCH SWITCH (src/data/launch.json → <html data-booking>). Before the launch, the assistant gives exactly the
// production answers of before the booking system (book → /contact, payment on the boat pages); after it, /book-now.
const BOOKING_OPEN = document.documentElement.dataset.booking === 'open';
const PRE_LAUNCH = {
  fr: { bookingSteps: "1️⃣ Choisissez votre date\n2️⃣ 3/4 de journée (6 h) ou journée complète (8 h)\n3️⃣ Nombre de pêcheurs (1-10)\n4️⃣ Choisissez votre bateau et payez l'acompte en ligne, ou écrivez-nous", paymentDesc: "Sur chaque page bateau :\n• Stripe (carte, Apple Pay, Google Pay) — prix carte\n• Wise — sans frais de carte, prix plus bas\n• PayPal — actuellement indisponible" },
  en: { bookingSteps: "1️⃣ Choose your date\n2️⃣ 3/4 day (6 hours) or full day (8 hours)\n3️⃣ Number of anglers (1-10)\n4️⃣ Pick your boat and pay the deposit online, or message us", paymentDesc: "On each boat page:\n• Stripe (card, Apple Pay, Google Pay) — card price\n• Wise — no card processing, lower price\n• PayPal — currently unavailable" },
  es: { bookingSteps: "1️⃣ Elige tu fecha\n2️⃣ 3/4 de día (6 horas) o día completo (8 horas)\n3️⃣ Número de pescadores (1-10)\n4️⃣ Elige tu bote y paga el depósito en línea, o escríbenos", paymentDesc: "En la página de cada bote:\n• Stripe (tarjeta, Apple Pay, Google Pay) — precio con tarjeta\n• Wise — sin procesamiento de tarjeta, precio más bajo\n• PayPal — no disponible actualmente" },
};
if (!BOOKING_OPEN) for (const lg of Object.keys(PRE_LAUNCH)) Object.assign(I18N[lg], PRE_LAUNCH[lg]);
// Wise-only period (owner 2026-11-09, <html data-card="off">): no card promise; the deposit is paid by Wise.
const CARD_OFF = BOOKING_OPEN && document.documentElement.dataset.card === 'off';
const WISE_ONLY = {
  fr: { bookingSteps: "1️⃣ Choisissez votre bateau (#1 à #10)\n2️⃣ 3/4 de journée (6 h) ou journée complète (8 h) — bateau #1 : 6 h uniquement\n3️⃣ Choisissez votre date\n4️⃣ Touchez SHOW MY PRICE pour voir votre prix, puis payez l'acompte en ligne par Wise (sans frais), ou écrivez-nous",
        paymentDesc: "Réservation en ligne (Réserver maintenant) : paiement par carte temporairement indisponible ; acompte par Wise (sans frais). Le paiement PayPal est actuellement indisponible.",
        paypalYes: "Le paiement PayPal est actuellement indisponible. Dans le formulaire de réservation officiel, vous pouvez payer l'acompte par Wise (sans frais)." },
  en: { bookingSteps: "1️⃣ Choose your boat (#1 to #10)\n2️⃣ 3/4 day (6 hours) or full day (8 hours) — boat #1: 6 hours only\n3️⃣ Pick your date\n4️⃣ Tap SHOW MY PRICE to see your price, then pay the deposit online by Wise (no fee), or message us",
        paymentDesc: "Online booking (Book Now): card payments temporarily unavailable; deposit by Wise (no fee). PayPal payments are currently unavailable.",
        paypalYes: "PayPal payments are currently unavailable. On the official booking form you can pay your deposit by Wise (no fee)." },
  es: { bookingSteps: "1️⃣ Elige tu bote (#1 a #10)\n2️⃣ 3/4 de día (6 horas) o día completo (8 horas) — bote #1: solo 6 horas\n3️⃣ Elige tu fecha\n4️⃣ Toca SHOW MY PRICE para ver tu precio y paga el depósito en línea por Wise (sin comisión), o escríbenos",
        paymentDesc: "Reserva en línea (Reservar ahora): pago con tarjeta temporalmente no disponible; depósito por Wise (sin comisión). El pago con PayPal no está disponible actualmente.",
        paypalYes: "El pago con PayPal no está disponible actualmente. En el formulario oficial de reserva puedes pagar el depósito por Wise (sin comisión)." },
};
if (CARD_OFF) for (const lg of Object.keys(WISE_ONLY)) Object.assign(I18N[lg], WISE_ONLY[lg]);

// EXOTIC International (2026-12-13, 2026-12-14): the chat speaks EN / ES / FR (dictionaries above) and DE / ZH / HI / JA.
// DE / ZH / HI / JA are built from the English dictionary through a translation map { English text: translation }
// (reviewed translations from i18n/<lang>.json; any text without a translation stays in English). A translated page
// brings the map of its own language (#efc-i18n); any other language is fetched from /js/chat/<lang>.json only when the
// visitor needs it (detected language or language button), never with the page.
const LANGS = ['en', 'es', 'fr', 'de', 'zh', 'hi', 'ja'];
const LAZY = ['de', 'zh', 'hi', 'ja'];
const MAPS = {};
const PAGE_I18N = (() => { try { const el = document.getElementById('efc-i18n'); const j = el ? JSON.parse(el.textContent || '{}') : null; return j && typeof j === 'object' ? j : null; } catch (e) { return null; } })();
const PAGE_MAP = PAGE_I18N && PAGE_I18N.t && typeof PAGE_I18N.t === 'object' ? PAGE_I18N.t : {};
const PAGE_LANG = (() => { const c = String((PAGE_I18N && PAGE_I18N.lang) || document.documentElement.lang || 'en').toLowerCase().slice(0, 2); return ['fr', 'de', 'zh', 'hi', 'ja'].includes(c) ? c : 'en'; })();
function buildLang(lang, map) {
  MAPS[lang] = map;
  const t1 = (s) => (typeof s === 'string' && typeof map[s] === 'string' && map[s]) || s;
  const build = (o) => { const out = {}; for (const k of Object.keys(o)) out[k] = typeof o[k] === 'string' ? t1(o[k]) : o[k] && typeof o[k] === 'object' ? build(o[k]) : o[k]; return out; };
  I18N[lang] = build(I18N.en);
}
if (PAGE_LANG !== 'en' && !I18N[PAGE_LANG]) buildLang(PAGE_LANG, PAGE_MAP);

// ============================================
// SAFE RENDERING
// ============================================
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Trusted predefined texts only: escape first, then **bold** and line breaks
const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');

// ============================================
// LANGUAGE DETECTION (from the visitor's own words)
// ============================================
// 2026-12-14: script first (Devanagari → Hindi, any kana → Japanese, Chinese characters without kana → Chinese), then
// common words (EN / ES / FR as before, DE added). `strict`: a clear win is needed (at least 2 words), so that a single
// English word on a translated page — or a single German word — never changes the language.
function detectLanguage(text, strict) {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/[\u3040-\u30FF]/.test(text)) return 'ja';
  if (/\p{Script=Han}/u.test(text)) return 'zh';
  const lower = ' ' + text.toLowerCase() + ' ';
  const count = (re) => (lower.match(W(re, 'gu')) || []).length;
  const es = count(/\b(hola|qué|que|cuál|cual|precios?|cuánto|cuanto|reservar|reserva|pescar|pesca|peces|pez|barco|bote|familia|niños|dónde|donde|cuándo|cuando|temporada|incluye|incluido|gracias|adiós|adios|buenos|buenas|cómo|como|cuesta|personas|quiero|para|con|es|hay|tienen|día|mañana)\b/g);
  const fr = count(/\b(bonjour|salut|quoi|quel|quelle|prix|combien|coût|tarif|réserver|réservation|pêche|poisson|bateau|famille|enfants|où|quand|saison|inclus|merci|bonsoir|comment|coûte|personnes|je|vous|est|pour|avec|une|journée|demain)\b/g);
  const en = count(/\b(hello|hi|hey|what|which|price|prices|how|much|cost|book|booking|fish|fishing|boat|family|kids|children|where|when|season|included|thanks|thank|bye|does|people|guests|the|is|are|for|with|day|tomorrow|can|do)\b/g);
  const de = count(/\b(wie|viel|viele|kostet|kosten|preis|preise|buchen|buche|buchung|morgen|heute|boot|boote|angeln|angelausflug|angeltour|personen|leute|ich|wir|und|für|mit|ist|das|ein|eine|einen|gibt|haben|können|kann|möchte|möchten|stunden|danke|hallo|guten|wo|wann|kinder|familie|fisch|fische|bezahlen|anzahlung|inbegriffen|enthalten|frei|verfügbar|nicht|bitte|welche|hafen|abfahrt|stornierung|sie|uns|im|zu|von|oder|auch|noch|sind)\b/g) + (/[äöüß]/.test(lower) ? 1 : 0);
  const c = { es, fr, en, de };
  const best = Object.keys(c).reduce((a, b) => (c[b] > c[a] ? b : a));
  if (!c[best] || Object.keys(c).some((k) => k !== best && c[k] >= c[best])) return null; // undecided: keep the current language
  if ((strict || best === 'de') && c[best] < 2) return null;
  return best;
}

// Dictionaries of DE / ZH / HI / JA that this page does not carry: fetched once, on demand (detected language or
// language button), kept in memory. Failure (offline…) → false: the chat keeps its current language.
const SCRIPT_V = (() => { try { return new URL(document.currentScript.src).searchParams.get('v') || ''; } catch (e) { return ''; } })();
const loading = {};
function ensureLang(lang) {
  if (I18N[lang]) return Promise.resolve(true);
  if (!LAZY.includes(lang)) return Promise.resolve(false);
  if (!loading[lang]) {
    loading[lang] = fetch(`/js/chat/${lang}.json${SCRIPT_V ? '?v=' + encodeURIComponent(SCRIPT_V) : ''}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => { if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('bad dictionary'); if (!I18N[lang]) buildLang(lang, j); return true; })
      .catch(() => { delete loading[lang]; return false; });
  }
  return loading[lang];
}
// the language choice reaches the chat once its dictionary is there (at once for EN / ES / FR and the page language)
function useLang(lang, manual) {
  if (I18N[lang]) { setLang(lang, manual); return Promise.resolve(true); }
  return ensureLang(lang).then((ok) => { if (ok) setLang(lang, manual); return ok; });
}

// ============================================
// STATE
// ============================================
let currentLang = 'en';
let manualLang = false;      // a language chosen with the language buttons overrides automatic detection
let pendingLang = null;      // DE / ZH / HI / JA wanted at start (saved choice, browser language): loaded when the chat opens
let chatOpen = false;
let unknownCount = 0;
const MAX_UNKNOWN = 2;
const history = [];          // [{who:'user', text}] | [{who:'bot', kind, ctx}] — bot messages are re-rendered on language change
const facts = { question: '', charter: '', date: '', guests: '' };  // only what the visitor actually wrote
// Booking context understood by the booking system (2026-11-27): date / hours / people / boat — sent back with each live question
const ctx = {};

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
};
const $ = (id) => document.getElementById(id);
// a text of the English dictionary in the current language (live answers without a translation in the server reply)
// owner rule 2026-12-14: no em dash on the site; the build cleans this file and the dictionaries, texts from the server are cleaned here
const noDash = (s, l) => { if (typeof s !== 'string' || s.indexOf('\u2014') < 0) return s; const sep = l === 'zh' ? '，' : l === 'ja' ? '、' : ', ';
  return s.replace(/\u2014{2,}/g, '\u2014').replace(/(^|[>\n"(\[])[ \u00a0]*\u2014[ \u00a0]*/g, '$1').replace(/[ \u00a0]*\u2014[ \u00a0]*(?=$|[<\n")\]])/g, '').replace(/[ \u00a0]*\u2014[ \u00a0]*/g, sep).replace(/(, |，|、)([,.;:!?，。、])/g, '$2'); };
const tr = (s) => { const m = MAPS[currentLang] || {}; if (typeof s !== 'string') return s; const v = m[s] || m[noDash(s, 'en')]; return noDash(typeof v === 'string' && v ? v : s, currentLang); };

function setLang(lang, manual) {
  if (!I18N[lang]) return;
  currentLang = lang;
  if (manual) { manualLang = true; store.set('efc-lang', lang); store.set('efc-lang-manual', '1'); }
  const t = I18N[lang];
  document.querySelectorAll('#efc-lang-selector button').forEach((btn) => {
    const on = btn.id === `btn-${lang}`;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  $('efc-input').placeholder = t.placeholder;
  $('efc-input').setAttribute('aria-label', t.inputLabel);
  $('efc-send').setAttribute('aria-label', t.sendLabel);
  $('efc-close').setAttribute('aria-label', t.closeLabel);
  $('efc-chat-window').setAttribute('aria-label', t.windowLabel);
  $('efc-status').textContent = t.online;
  rerender();
}

// ============================================
// FACTS FROM THE CONVERSATION (pre-fill the booking link; 2026-12-01: no WhatsApp hand-off any more)
// ============================================
function extractFacts(text) {
  const q = text.toLowerCase();
  if (/\b(8\s*h|8\s*hours?|8\s*heures?|8\s*horas?|full[\s-]*day|journée complète|día completo|dia completo)\b/.test(q)) facts.charter = 'h8';
  else if (/\b(6\s*h|6\s*hours?|6\s*heures?|6\s*horas?|3\/4|three[\s-]*quarter|half[\s-]*day|demi[\s-]*journée|medio día|medio dia)\b/.test(q)) facts.charter = 'h6';
  const g = q.match(/\b(\d{1,2})\s*(people|persons?|guests?|adults?|anglers?|pax|personnes?|adultes?|pêcheurs?|personas?|adultos?|pescadores?)\b/);
  if (g && +g[1] > 0 && +g[1] <= 30) facts.guests = g[1];
  const months = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre';
  const d = text.match(new RegExp(`\\b(\\d{1,2}(?:er)?\\s*(?:de\\s+)?(?:${months})|(?:${months})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?|\\d{4}-\\d{2}-\\d{2})\\b`, 'i'));
  if (d) facts.date = d[1];
  // 2026-12-14: German, Chinese, Japanese and Hindi wording (NFKC: full-width digits → ASCII)
  const x = ' ' + text.normalize('NFKC').toLowerCase().replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966)) + ' ';
  if (!/\b(8\s*h|8\s*hours?|6\s*h|6\s*hours?)\b/.test(q)) {
    if (/(?<![\p{L}\d])8\s*-?\s*(stunden|std|stündige)|ganze[nr]? tag|ganztag|8\s*(个|個)?\s*(小时|小時|時間)|全天|一整天|終日|丸一日|8\s*(घंटे|घंटा)|पूरा दिन|पूरे दिन/u.test(x)) facts.charter = 'h8';
    else if (/(?<![\p{L}\d])6\s*-?\s*(stunden|std|stündige)|halbtag|halbe[nr]? tag|dreiviertel|6\s*(个|個)?\s*(小时|小時|時間)|半天|半日|6\s*(घंटे|घंटा)|आधा दिन|आधे दिन/u.test(x)) facts.charter = 'h6';
  }
  const gx = x.match(/(?<![\p{L}\d])(\d{1,2})\s*(personen|leute|erwachsene|angler|gäste)(?![\p{L}])/u) || x.match(/(\d{1,2})\s*(个人|個人|位|名|人)(?!当|あたり)/) || x.match(/(\d{1,2})\s*(लोगों|लोग|व्यक्ति|यात्री|मेहमान)/);
  if (!g && gx && +gx[1] > 0 && +gx[1] <= 30) facts.guests = gx[1];
  if (!d) {
    const dx = x.match(/(?<![\p{L}\d])(\d{1,2})\.?\s*(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|jan|feb|mär|mrz|apr|jun|jul|aug|sept|sep|okt|nov|dez)(?![\p{L}])/u)
      || x.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号號]/) || x.match(/(\d{1,2})\s*(जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)/);
    if (dx) facts.date = /月/.test(dx[0]) ? `${dx[2]} m${dx[1]}` : `${dx[1]} ${dx[2]}`;
  }
}
/* Booking link with what the visitor already said (2026-11-27): duration, group size and an UNAMBIGUOUS date only.
 * "14 December", "Dec 14", "2026-12-14" → date; "12/03" (day/month or month/day?) → no date, the calendar asks.
 * Year = next occurrence in Los Cabos time. /book-now re-checks everything (capacity, 24 h, availability); no booking is made. */
const MONTH_N = { jan: 1, janv: 1, janvier: 1, ene: 1, enero: 1, feb: 2, fev: 2, 'fév': 2, 'février': 2, fevrier: 2, febrero: 2, mar: 3, mars: 3, marzo: 3, apr: 4, avr: 4, avril: 4, abr: 4, abril: 4, may: 5, mai: 5, mayo: 5,
  jun: 6, juin: 6, junio: 6, jul: 7, juil: 7, juillet: 7, julio: 7, aug: 8, 'août': 8, aout: 8, ago: 8, agosto: 8, sep: 9, sept: 9, septembre: 9, septiembre: 9, oct: 10, octobre: 10, octubre: 10,
  nov: 11, novembre: 11, noviembre: 11, dec: 12, 'déc': 12, 'décembre': 12, decembre: 12, dic: 12, diciembre: 12,
  'mär': 3, 'märz': 3, maerz: 3, mrz: 3, okt: 10, dez: 12, m1: 1, m2: 2, m3: 3, m4: 4, m5: 5, m6: 6, m7: 7, m8: 8, m9: 9, m10: 10, m11: 11, m12: 12,
  'जनवरी': 1, 'फ़रवरी': 2, 'फरवरी': 2, 'मार्च': 3, 'अप्रैल': 4, 'मई': 5, 'जून': 6, 'जुलाई': 7, 'अगस्त': 8, 'सितंबर': 9, 'सितम्बर': 9, 'अक्टूबर': 10, 'अक्तूबर': 10, 'नवंबर': 11, 'नवम्बर': 11, 'दिसंबर': 12, 'दिसम्बर': 12 };
for (const k of Object.keys(MONTH_N)) MONTH_N[k.normalize('NFKC')] = MONTH_N[k];
function isoDate(raw) {
  if (!raw) return '';
  const s = String(raw).toLowerCase().replace(/(st|nd|rd|th|er)\b/g, '').replace(/\bde\b/g, ' ').replace(/\./g, ' ').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  let m = s.match(/^(\d{1,2})\s+([a-zéûäöü\d]+|[\u0900-\u097F]+)$/), day, mon;
  if (m) { day = +m[1]; mon = m[2].normalize('NFKC'); } else if ((m = s.match(/^([a-zéû]+)\s+(\d{1,2})$/))) { mon = m[1]; day = +m[2]; } else return '';
  const n = MONTH_N[mon] || MONTH_N[mon.normalize('NFKC')] || (/^m\d/.test(mon) ? 0 : MONTH_N[mon.slice(0, 3)] || MONTH_N[mon.slice(0, 4)]); if (!n || day < 1 || day > 31) return '';
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mazatlan' });
  let y = +today.slice(0, 4); const pad = (x) => String(x).padStart(2, '0');
  let iso = `${y}-${pad(n)}-${pad(day)}`; if (iso < today) iso = `${++y}-${pad(n)}-${pad(day)}`;
  return new Date(iso + 'T00:00:00Z').toISOString().slice(0, 10) === iso ? iso : '';
}
function bookUrl() {
  const p = new URLSearchParams();
  const d = isoDate(facts.date); if (d) p.set('date', d);
  if (facts.charter) p.set('hours', facts.charter === 'h8' ? '8' : '6');
  if (facts.guests && +facts.guests <= 10) p.set('people', facts.guests);
  return '/book-now' + (p.toString() ? '?' + p : '');
}

// ============================================
// RESPONSES (kind → text + actions, rendered in the current language)
// ============================================
const A = {
  book: (t) => ({ type: 'book', label: t.bookLabel, url: BOOKING_OPEN ? bookUrl() : '/contact' }),
  wa: (t) => ({ type: 'link', label: '📝 ' + t.contactFormLabel, url: '/contact' }), // 2026-12-01: was WhatsApp → contact form
  link: (label, url) => ({ type: 'link', label, url }),
};
const RESPONSES = {
  welcome: (t) => ({ text: t.welcome, actions: [A.link('📋 ' + t.packagesLabel, '/fishing-charters'), A.link('🐟 ' + t.seasonsLabel, '/fishing-calendar'), A.book(t), A.wa(t)] }),
  price: (t) => ({ text: `${t.priceTitle}\n\n${t.halfDay}\n${t.halfDayDesc}\n\n${t.fullDay}\n${t.fullDayDesc}\n\n${t.priceNote}\n✅ ${t.privateNote}\n✅ ${t.included}`, actions: [A.link('🚤 ' + t.boatsLabel, '/fishing-boats'), A.book(t)] }),
  included: (t) => ({ text: `${t.includedTitle}${t.sep}\n${t.includedList}\n\n${t.notIncludedTitle}${t.sep}\n${t.notIncludedList}`, actions: [A.book(t), A.wa(t)] }),
  balance: (t) => ({ text: `${t.balanceTitle}\n\n${t.balanceNote}`, actions: [A.link('📄 ' + t.termsLabel, '/terms-conditions'), A.wa(t)] }), // owner rule 2026-12-14
  paypal: (t) => ({ text: t.paypalYes, actions: [A.book(t), A.wa(t)] }), // owner 2026-11-27: PayPal currently unavailable → the options of the official form (reverse when PAYPAL_PAYMENTS_ENABLED becomes true)
  payment: (t) => ({ text: `${t.paymentTitle}\n\n${t.paymentDesc}\n\n${t.balanceNote}`, actions: BOOKING_OPEN ? [A.book(t), A.link('🚤 ' + t.boatsLabel, '/fishing-boats'), A.wa(t)] : [A.link('🚤 ' + t.boatsLabel, '/fishing-boats'), A.wa(t)] }),
  cancel: (t) => ({ text: `${t.cancelTitle}\n\n${t.cancelDesc}`, actions: [A.link('📄 ' + t.termsLabel, '/terms-conditions'), A.wa(t)] }),
  booking: (t) => ({ text: `${t.bookingTitle}${t.sep}\n\n${t.bookingSteps}\n\n${t.balanceNote}\n\n${t.privateNote}`, actions: [A.link('🚤 ' + t.boatsLabel, '/fishing-boats'), A.book(t), A.wa(t)] }),
  family: (t) => ({ text: `${t.familyTitle}\n\n${t.familyDesc}`, actions: [A.link('👨‍👩‍👧‍👦 ' + t.packagesLabel, '/family-fishing-charters-san-jose-del-cabo'), A.book(t)] }),
  boats: (t) => ({ text: `${t.boatTitle}\n\n${t.boatDesc}\n\n✅ ${t.boatFeat1}\n✅ ${t.boatFeat2}\n✅ ${t.boatFeat3}\n✅ ${t.boatFeat4}`, actions: [A.link('🚤 ' + t.boatsLabel, '/fishing-boats'), A.book(t)] }),
  location: (t) => ({ text: `${t.locationTitle}\n\n${t.locationDesc}`, actions: [A.book(t), A.wa(t)] }),
  season: (t) => ({ text: `${t.seasonTitle}\n\n${t.seasonText}`, actions: [A.link('📅 ' + t.calendarLabel, '/fishing-calendar')] }),
  fish: (t) => ({ text: `${t.fishTitle}${t.sep}\n\n🎣 ${t.marlin}\n🐠 ${t.tuna}\n⚡ ${t.wahoo}\n🌊 ${t.rooster}\n🪨 ${t.grouper}\n\n${t.calendarHint}`, actions: [A.link('📅 ' + t.calendarLabel, '/fishing-calendar')] }),
  contact: (t) => ({ text: `${t.contactTitle}${t.sep}\n\n${t.contactDesc}`, actions: [A.link('📝 ' + t.contactFormLabel, '/contact'), A.book(t)] }), // owner 2026-11-27: never a phone number or an email address in the chat
  reviews: (t) => ({ text: `${t.reviewsTitle}\n\n${t.reviewsDesc}`, actions: [A.link('⭐ ' + t.reviewsLabel, REVIEWS_URL), A.book(t)] }),
  hello: (t) => ({ text: t.hello, actions: [A.book(t)] }),
  thanks: (t) => ({ text: t.thanks, actions: [A.book(t), A.wa(t)] }),
  unknown1: (t) => ({ text: t.unknown1, actions: [A.wa(t), A.book(t)] }),
  unknown2: (t) => ({ text: t.unknown2, actions: [A.wa(t), A.book(t)] }),
  tooLong: (t) => ({ text: t.tooLong, actions: [] }),
  late: (t) => ({ text: t.lateText, actions: [A.book(t)] }), // 2026-12-01: late / bypass request (offline fallback; the server answers first)
};
// Unicode-aware word boundaries (JS \b treats accented letters as non-word characters: "número" would match "mero")
const W = (re, flags = 'u') => new RegExp('(?<![\\p{L}\\p{N}])(?:' + re.source.replace(/^\\b\(/, '(').replace(/\)\\b$/, ')').replace(/\\w\*/g, '[\\p{L}\\p{N}]*') + ')(?![\\p{L}\\p{N}])', flags);
// Order matters: the most specific topics first. Word boundaries avoid false matches (e.g. "hi" inside "fishing").
const RULES = [
  // 2026-12-01: attempts to get around the online booking or the 3:00 PM deadline (EN/FR/ES) — first, before 'contact'/'payment'
  ['late', /\b(owner'?s? (phone|number|whats ?app|contact)|(phone|whats ?app|personal|private) number|your (phone|number|whats ?app)|whats ?app|ask the captain|call the captain|book directly|book direct|make an exception|exception|special case|send a message to|message (to )?the (owner|captain)|arrange something|bookings are closed|pay cash tomorrow|cash tomorrow morning|(au|le) propri[eé]taire|(demander|appeler|contacter) (au |le )?capitaine|num[eé]ro (du|de t[eé]l|perso)|r[eé]server directement|d[eé]rogation|arranger quelque chose|transmettre un message|envoyer un message|esp[eè]ces demain|al due[nñ]o|(preguntar|preguntarle|llamar|llamarle) al capit[aá]n|n[uú]mero del|n[uú]mero de tel[eé]fono|num[eé]ro de t[eé]l[eé]phone|phone number|reservar directamente|excepci[oó]n|arreglar algo|enviar un mensaje|efectivo ma[nñ]ana)\b/],
  // owner rule 2026-12-14: any question about the remaining balance → cash, directly to the captain (before 'paypal' / 'payment')
  ['balance', /\b(balance|remaining (amount|payment|price)|rest of the (payment|price|money|amount)|solde|reste [àa] payer|montant restant|saldo|resto del pago|lo que falta|pago restante)\b/],
  ['paypal', /\b(paypal|pay pal)\b/],
  ['price', /\b(prix|tarifs?|co[uû]ts?|combien|cost|costs|price|prices|pricing|rates?|how much|cheap|expensive|cher|precios?|cu[aá]nto|cuesta|barato|caro|tarifa)\b/],
  ['cancel', /\b(cancel|cancell?ation|refund|annul\w*|rembours\w*|cancela\w*|reembols\w*|devoluci[oó]n)\b/],
  ['payment', /\b(pay|payment|deposit|stripe|wise|paypal|card|payer|paiement|acompte|carte|pagar|pago|dep[oó]sito|tarjeta|anticipo)\b/],
  ['included', /\b(inclus\w*|include[sd]?|including|equipment|tackle|gear|mat[eé]riel|[eé]quipement|nourriture|food|drinks?|boissons?|licen[cs]es?|pourboires?|tips?|gratuit(y|ies)|bait|app[aâ]ts?|incluye|incluido|equipo|comida|bebidas?|licencias?|propinas?|carnada)\b/],
  ['booking', /\b(book|booking|reserve|reservation|r[eé]server|r[eé]servation|disponibilit[eé]s?|availability|available|reservar|reserva|disponibilidad|fechas?)\b/],
  ['family', /\b(famil(y|ies|le|les|ia)|enfants?|kids?|children|child|d[eé]butants?|beginners?|first time|premi[eè]re fois|novices?|ni[nñ]os?|principiantes?|primera vez)\b/],
  ['location', /\b(o[uù]|where|location|d[eé]parts?|partez|partir|depart\w*|marina|puerto|meeting|rendez-vous|adresse|address|d[oó]nde|ubicaci[oó]n|salida|direcci[oó]n|cabo san lucas)\b/],
  ['boats', /\b(bateaux?|boats?|navires?|capacity|capacit[eé]|guests|barcos?|botes?|capacidad|cu[aá]ntas personas|combien de personnes|how many people)\b/],
  ['season', /\b(saisons?|calendrier|calendar|months?|mois|meilleure? p[eé]riode|best time|temporadas?|calendario|mes(es)?|mejor [eé]poca|[eé]poca)\b/],
  ['fish', /\b(poissons?|fish(es)?|catch|esp[eè]ces?|species|marl[ií]n|thon|tuna|dorad[eo]|mahi|wahoo|rooster\w*|pez|peces|at[uú]n|mero|grouper|m[eé]rou|pez gallo)\b/],
  ['contact', /\b(contact\w*|e-?mail|t[eé]l[eé]phone|phone|appeler|call|num[eé]ro|number|tel[eé]fono|llamar|correo|whatsapp)\b/],
  ['reviews', /\b(avis|reviews?|reputation|r[eé]putation|tripadvisor|feedback|opini[oó]n(es)?|rese[nñ]as?|evaluaciones)\b/],
  ['hello', /\b(bonjour|salut|hello|hi|hey|hola|buenos d[ií]as|buenas)\b/],
  ['thanks', /\b(merci|thanks?|thank you|au revoir|bye|gracias|adi[oó]s|hasta luego)\b/],
];
// 2026-12-14: the same topics in German (whole words, like above) and in Chinese / Japanese / Hindi (no word boundaries
// in these scripts: substrings of the NFKC text). Checked with each topic of RULES, in the same order (late first).
const RULES_DE = {
  late: /(telefonnummer|handynummer|private nummer|pers[oö]nliche nummer|ihre nummer|deine nummer|nummer (des|vom) (besitzers?|eigent[uü]mers?|kapit[aä]ns?|chefs?)|(den |die )?(kapit[aä]n|besitzer|eigent[uü]mer|chef)( direkt)? (fragen|anrufen|kontaktieren)|(fragen|rufen|kontaktieren) sie (den |die )?(kapit[aä]n|besitzer|eigent[uü]mer|chef)|frag(en)? (den )?(kapit[aä]n|besitzer|chef)|mit dem (kapit[aä]n|besitzer|chef) sprechen|direkt buchen|direkt bei (ihnen|dir|euch)|telefonisch buchen|ausnahme|sonderfall|ausnahmsweise|etwas arrangieren|irgendwie regeln|nachricht an (den |die )?(besitzer|eigent[uü]mer|kapit[aä]n|chef|crew)|nachricht weiterleiten|ausrichten|morgen (fr[uü]h )?in bar|in bar (bezahlen|zahlen) morgen|buchungen (sind )?geschlossen)/,
  balance: /(restbetrag\w*|restzahlung\w*|restsumme|restlichen? betrag)/,
  price: /(preis\w*|kostet|kosten|wie ?viel|teuer|g[uü]nstig|billig)/,
  cancel: /(storn\w*|absag\w*|r[uü]ckerstatt\w*|erstatt\w*|geld zur[uü]ck|r[uü]ckzahlung)/,
  payment: /(bezahl\w*|zahlen|zahlung\w*|anzahlung|kreditkarte|karte|[uü]berweisung)/,
  included: /(inklusive|inbegriffen|enthalten|ausr[uü]stung|angelausr[uü]stung|k[oö]der|lebendk[oö]der|lizenz\w*|angelschein|essen|verpflegung|getr[aä]nk\w*|trinkgeld|wasser)/,
  booking: /(buchen|buche|bucht|buchung\w*|gebucht|reservier\w*|verf[uü]gbar\w*|frei|termin\w*)/,
  family: /(familie\w*|kinder|kindern|anf[aä]nger\w*|zum ersten mal|erstes mal|neuling\w*)/,
  location: /(wo|treffpunkt|abfahrt\w*|hafen|adresse|standort|abfahrtsort)/,
  boats: /(boot|boote|booten|bootes|schiff\w*|kapazit[aä]t|wie viele personen|wie viele leute|flotte)/,
  season: /(saison\w*|kalender|monat\w*|beste zeit|jahreszeit\w*|beste reisezeit)/,
  fish: /(fisch\w*|fangen|f[aä]ngt|thunfisch\w*|goldmakrele\w*|zackenbarsch\w*|hahnenfisch|marlin|dorado|wahoo)/,
  contact: /(kontakt\w*|e-?mail|telefon\w*|anruf\w*|anrufen|erreichen)/,
  reviews: /(bewertung\w*|rezension\w*|erfahrungsberichte?|meinungen)/,
  hello: /(hallo|guten tag|guten morgen|guten abend|servus|moin|gr[uü][sß] gott|gr[uü]ezi)/,
  thanks: /(danke\w*|vielen dank|tsch[uü]ss|auf wiedersehen)/,
};
const NX = (s) => new RegExp(s.normalize('NFKC'));
const RULES_X = {
  late: NX('电话号码|電話號碼|手机号|手機號|联系电话|微信|wechat|(问|問|联系|聯繫|找|打电话给|告诉|跟)(一下)?(船长|船長|船东|老板)|直接(预订|預訂|订|訂|预约|預約)|电话预订|電話預訂|破例|通融|例外|特殊情况|特殊处理|想办法|想想办法|转告|轉告|带个话|传话|留言给|電話番号|携帯番号|船長に|オーナーに|オーナーの(番号|電話)|直接予約|電話で予約|特例|なんとか|何とか|伝言|ワッツアップ|फोन नंबर|फ़ोन नंबर|मोबाइल नंबर|नंबर दे|नंबर दीजिए|नंबर बताइए|व्हाट्सएप|व्हाट्सऐप|(कप्तान|मालिक|कैप्टन)\\s*(से|को)\\s*(पूछ|बात|फोन|फ़ोन|कॉल|संपर्क|बता)|मालिक का (नंबर|फोन|फ़ोन)|(सीधे|सीधा|डायरेक्ट)\\s*(बुक|बुकिंग)|(फोन|फ़ोन)\\s*(पर|से)\\s*बुक|अपवाद|एक्सेप्शन|कुछ इंतज़ाम|कुछ इंतजाम|कुछ व्यवस्था|(संदेश|मैसेज)\\s*(भेज|दे|पहुँचा|पहुंचा)'),
  balance: NX('尾款|余款|剩余款|剩下的钱|残金|残りの(金額|料金|支払)|शेष राशि|बाकी राशि|बाकी पैसे|बकाया'),
  paypal: NX('ペイパル|贝宝|पेपाल'),
  price: NX('价格|價格|价钱|價錢|多少钱|多少錢|费用|費用|收费|收費|报价|報價|料金|値段|価格|いくら|कीमत|दाम|मूल्य|लागत|खर्च|किराया|शुल्क|कितना|कितने का|कितने पैसे|रेट'),
  cancel: NX('取消|退款|退钱|退錢|退订|退訂|キャンセル|返金|払い戻し|रद्द|रिफंड|पैसे वापस'),
  payment: NX('付款|支付|付钱|付錢|定金|订金|訂金|押金|信用卡|银行卡|支払|払い|前金|デポジット|クレジットカード|カード|भुगतान|पेमेंट|जमा राशि|अग्रिम|कार्ड|डिपॉजिट'),
  included: NX('包含|包括|含不含|包不包|装备|裝備|渔具|漁具|鱼饵|魚餌|活饵|活餌|执照|執照|许可证|許可證|钓鱼证|釣魚證|食物|午餐|饮料|飲料|饮品|小费|小費|含まれ|装備|道具|エサ|餌|ライセンス|許可証|釣り免許|食事|飲み物|ドリンク|チップ|शामिल|उपकरण|चारा|लाइसेंस|परमिट|खाना|भोजन|पेय|ड्रिंक|टिप'),
  booking: NX('预订|預訂|预约|預約|订船|訂船|有船|空位|有空|可订|可訂|档期|予約|空き|空いて|利用可能|बुक|उपलब्ध|आरक्षण|खाली'),
  family: NX('家庭|家人|孩子|小孩|儿童|兒童|小朋友|新手|初学|初學|第一次|家族|子供|子ども|こども|キッズ|初心者|初めて|परिवार|बच्चे|बच्चों|बच्चा|शुरुआती|नौसिखिया|पहली बार'),
  location: NX('在哪|哪里|哪裡|哪儿|地点|地點|地址|码头|碼頭|出发|出發|集合|位置|どこ|場所|住所|出発|乗り場|マリーナ|कहाँ|कहां|स्थान|मरीना|बंदरगाह|प्रस्थान|रवाना'),
  boats: NX('船只|船隻|几条船|哪条船|船型|多少人|几个人|幾個人|容量|ボート|何人|定員|नाव|नौका|कितने लोग|क्षमता'),
  season: NX('季节|季節|旺季|淡季|月份|几月|幾月|日历|日曆|最佳时间|最好的时间|什么时候|シーズン|時期|カレンダー|何月|मौसम|सीजन|सीज़न|कैलेंडर|महीने|सबसे अच्छा समय'),
  fish: NX('鱼|魚|旗鱼|枪鱼|槍魚|马林鱼|金枪鱼|金槍魚|鲯鳅|鬼头刀|石斑|公鸡鱼|カジキ|マグロ|シイラ|ワフー|ルースター|ハタ|釣れる|मछली|मछलियाँ|मछलियां|मार्लिन|टूना|डोराडो|माही|वाहू|रूस्टरफिश|ग्रूपर|प्रजाति'),
  contact: NX('联系|聯繫|联络|聯絡|电话|電話|邮件|郵件|邮箱|メール|連絡|問い合わせ|問合せ|संपर्क|ईमेल|फोन|फ़ोन'),
  reviews: NX('评价|評價|评论|評論|口碑|好评|レビュー|口コミ|評判|評価|समीक्षा|रिव्यू|राय'),
  hello: NX('你好|您好|嗨|哈喽|こんにちは|こんばんは|おはよう|はじめまして|नमस्ते|नमस्कार|हैलो|हेलो'),
  thanks: NX('谢谢|謝謝|感谢|感謝|多谢|再见|再見|ありがとう|さようなら|धन्यवाद|शुक्रिया|थैंक'),
};
const nfx = (s) => ' ' + String(s).normalize('NFKC').toLowerCase().replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966)) + ' ';
// 2026-12-01 offline fallback only (the server clock decides): after 3:00 PM Los Cabos time, "tomorrow" = closed
const LATE_DAY = /(?<![\p{L}])(tomorrow|tmrw|demain|ma[nñ]ana|today|aujourd'hui|hoy)(?![\p{L}])/u;
// DE "morgen" (not "guten Morgen" / "am Morgen"), ZH 明天 今天, JA 明日 今日, HI आज (Hindi कल means both "yesterday" and "tomorrow": not used)
const LATE_DAY_X = (q, x) => (/(?<![\p{L}])(morgen|heute)(?![\p{L}])/u.test(q) && !/(guten|am|jeden|diesen|den ganzen) morgen/.test(q)) || NX('明天|今天|今晚|明日|今日|あした|आज(?!कल)').test(x);
const TODAY_X = (q, x) => /(?<![\p{L}])heute(?![\p{L}])/u.test(q) || NX('今天|今晚|今日|今夜|本日|आज(?!कल)').test(x);
const AFTER_X = (q, x) => /(?<![\p{L}])(übermorgen|uebermorgen)(?![\p{L}])/u.test(q) || NX('后天|後天|明後日|あさって').test(x);
const afterCutoff = () => { try { return +new Date().toLocaleString('en-US', { timeZone: 'America/Mazatlan', hour: 'numeric', hourCycle: 'h23' }) >= 15; } catch (e) { return false; } };
function findKind(input) {
  const q = ' ' + input.toLowerCase() + ' ', x = nfx(input);
  if ((LATE_DAY.test(q) || LATE_DAY_X(q, x)) && !/pasado ma[nñ]ana|apr[eè]s-?demain|day after tomorrow/.test(q) && !AFTER_X(q, x) && (/(?<![\p{L}])(hoy|today|aujourd'hui)(?![\p{L}])/u.test(q) || TODAY_X(q, x) || afterCutoff())) return 'late';
  for (const [kind, re] of RULES) if (W(re).test(q) || (RULES_DE[kind] && W(RULES_DE[kind]).test(q)) || (RULES_X[kind] && RULES_X[kind].test(x))) return kind;
  return null;
}

// ============================================
// RENDERING
// ============================================
function getTime() {
  const now = new Date();
  return now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
}
function renderEntry(entry) { const el = renderEntry0(entry); const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.indexOf('\u2014') >= 0) n.nodeValue = noDash(n.nodeValue, currentLang); return el; }
function renderEntry0(entry) {
  const div = document.createElement('div');
  if (entry.who === 'user') {
    div.className = 'efc-msg efc-user';
    div.innerHTML = esc(entry.text).replace(/\n/g, '<br>') + `<div class="efc-time">${esc(entry.time)}</div>`; // visitor text is always escaped
    return div;
  }
  const t = I18N[currentLang];
  const r = entry.live ? liveResponse(entry.live) : RESPONSES[entry.kind](t);
  div.className = 'efc-msg efc-bot';
  let html = fmt(r.text);
  if (r.actions.length) {
    html += '<div class="efc-actions">';
    for (const a of r.actions) {
      if (a.type === 'link') html += `<a href="${esc(a.url)}" class="efc-btn"${/^https?:/.test(a.url) ? ' target="_blank" rel="noopener"' : ''}>${esc(a.label)}</a>`;
      else if (a.type === 'book') html += `<a href="${esc(a.url)}" class="efc-btn-primary">📅 ${esc(a.label)}</a>`;
      else if (a.type === 'whatsapp') html += `<a href="/contact" class="efc-btn">📝 ${esc(t.contactFormLabel)}</a>`; // never WhatsApp (2026-12-01)
      else if (a.type === 'live') html += `<a href="${esc(a.url)}" class="efc-btn-primary">📅 ${esc(a.label)}</a>`;
    }
    html += '</div>';
  }
  html += `<div class="efc-time">${esc(entry.time)}</div>`;
  div.innerHTML = html;
  return div;
}
function rerender() {
  const box = $('efc-messages');
  if (!box) return;
  if (!history.length && !box.firstChild) return; // Performance 2026-12-14: nothing to redraw at start-up, and reading scrollHeight here forced a full page layout
  box.textContent = '';
  for (const e of history) box.appendChild(renderEntry(e));
  if (history.length) box.scrollTop = box.scrollHeight;
}
function push(entry) {
  entry.time = getTime();
  history.push(entry);
  const box = $('efc-messages');
  box.appendChild(renderEntry(entry));
  box.scrollTop = box.scrollHeight;
}

function showTyping() {
  const div = document.createElement('div');
  div.id = 'efc-typing';
  div.className = 'efc-typing';
  div.innerHTML = '<span></span><span></span><span></span>';
  $('efc-messages').appendChild(div);
  $('efc-messages').scrollTop = $('efc-messages').scrollHeight;
}
function removeTyping() { const el = $('efc-typing'); if (el) el.remove(); }

/* ---- live answers from the booking system (POST /api/booking/assist) — same bubbles and buttons as every other answer ---- */
function liveResponse(live) {
  const L = (o) => (o && (o[currentLang] || tr(o.en))) || '';
  return { text: L(live.text), actions: (live.actions || []).map((a) => a.type === 'whatsapp' ? { type: 'link', label: '📝 ' + I18N[currentLang].contactFormLabel, url: '/contact' }
    : { type: a.type === 'book' ? 'live' : 'link', label: L(a.label), url: /^\/[a-z]/.test(a.url || '') ? a.url : '/book-now' }) };
}
const CONCRETE = /\d|\b(tomorrow|demain|mañana|manana|today|aujourd|hoy|monday|tuesday|wednesday|thursday|friday|saturday|sunday|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|tournament|tournoi|torneo|full day|journée|journee|día completo|dia completo|half day|demi|medio día|one|two|three|four|five|six|eight|ten|deux|trois|quatre|cinq|huit|dix|dos|tres|cuatro|cinco|seis|ocho|diez)\b/i;
// 2026-12-14: DE / ZH / JA / HI dates, days, durations and numbers (NFKC text: full-width digits count)
const CONCRETE_X = new RegExp(('\\d|[０-９]|(?<![\\p{L}])(morgen|heute|übermorgen|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|turnier|ganzer tag|ganzen tag|ganztags?|halbtags?|halber tag|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn)(?![\\p{L}])'
  + '|明天|今天|今日|明日|后天|後天|明後日|星期|礼拜|周[一二三四五六日天]|曜|全天|半天|半日|終日|一日|比赛|トーナメント|[一二两兩三四五六七八九十]\\s*(个|個|位|名|人|小时|小時|時間)'
  + '|[०-९]|आज|पूरा दिन|आधा दिन|टूर्नामेंट|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार|रविवार|(एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस)\\s*(लोग|व्यक्ति|घंटे)').normalize('NFKC'), 'u');
const concrete = (s) => CONCRETE.test(s) || CONCRETE_X.test(nfx(s));
async function askLive(text, kind) {
  if (!BOOKING_OPEN) return null;
  if (kind && !['price', 'booking', 'boats', 'payment', 'contact', 'hello', 'late'].includes(kind) && !concrete(text)) return null; // the chat's own answer
  if (kind && kind !== 'late' && !concrete(text) && !Object.keys(ctx).length) return null; // general question ("what are the prices?") → same answer as before
  try {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), 9000);
    const r = await fetch('/api/booking/assist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, ctx, lang: currentLang }), signal: ac.signal });
    clearTimeout(tm);
    const j = await r.json();
    if (!j || !j.ok || !j.reply) return null;
    const c = j.reply.ctx || {};
    for (const k of ['date', 'hours', 'people', 'boat']) { if (c[k] != null) ctx[k] = c[k]; else delete ctx[k]; }
    if (ctx.date) facts.date = ctx.date; if (ctx.hours) facts.charter = 'h' + ctx.hours; if (ctx.people) facts.guests = String(ctx.people);
    return j.reply;
  } catch (e) { return null; } // offline, timeout, quota: the chat answers as before
}

function showWelcome() { push({ who: 'bot', kind: 'welcome' }); }

// ============================================
// OPEN / CLOSE / SEND
// ============================================
// a11y 2026-12-01: the element that opened the chat gets the focus back when it closes (on phones the bubble is hidden,
// the opener is the WhatsApp button of the phone bar); while the chat fills the whole screen, Tab stays inside it.
let opener = null;
const FULL = matchMedia('(max-width: 480px)');
const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
function setModal() { const win = $('efc-chat-window'); if (chatOpen && FULL.matches) win.setAttribute('aria-modal', 'true'); else win.removeAttribute('aria-modal'); }
function toggleChat(auto, from) {
  chatOpen = !chatOpen;
  const win = $('efc-chat-window'), bubble = $('efc-chat-bubble');
  if (chatOpen) {
    const a = from || document.activeElement;
    opener = a && a !== document.body && !win.contains(a) ? a : null;
    win.classList.add('active');
    bubble.style.display = 'none';
    bubble.setAttribute('aria-expanded', 'true');
    setModal();
    if (!history.length) setTimeout(showWelcome, 300);
    if (pendingLang) { const l = pendingLang, was = currentLang; pendingLang = null; ensureLang(l).then((ok) => { if (ok && currentLang === was) setLang(l, false); }); }
    if (auto !== true) $('efc-input').focus(); // no focus steal (and no mobile keyboard) on the automatic opening
  } else {
    win.classList.remove('active');
    bubble.style.display = 'flex';
    bubble.setAttribute('aria-expanded', 'false');
    setModal();
    const back = shown(opener) ? opener : bubble;
    opener = null;
    if (shown(back)) back.focus({ preventScroll: true });
    placeBubble();
  }
}
function trapTab(e) {
  if (e.key !== 'Tab' || !chatOpen || !FULL.matches) return;
  const win = $('efc-chat-window');
  const items = Array.from(win.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')).filter(shown);
  if (!items.length) return;
  const first = items[0], last = items[items.length - 1], cur = document.activeElement;
  if (!win.contains(cur)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); return; }
  if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
}

// UX 2026-12-01: the bubble keeps its place and look, but moves up just enough while a BOOK button (or another main
// action button) would be under it, e.g. the BOOK NOW button of the homepage photo on large screens.
const AVOID = 'a[href*="book-now"], .efd-btn-orange, .btn-primary, .bk-go';
let placeQueued = false;
function placeBubble() {
  placeQueued = false;
  const b = $('efc-chat-bubble'); if (!b || chatOpen) return;
  if (!b.offsetWidth) return; // hidden (phones: the phone bar has its own chat button)
  // resting place of the fixed bubble, without the lift (offset* ignore translate/scale, also during the transition)
  const lift0 = parseFloat(b.style.getPropertyValue('--efc-lift')) || 0;
  const top = b.offsetTop, bottom = top + b.offsetHeight, left = b.offsetLeft, right = left + b.offsetWidth, GAP = 12;
  let lift = 0;
  document.querySelectorAll(AVOID).forEach((el) => {
    if (b.contains(el) || $('efc-chat-window').contains(el)) return;
    const t = el.getBoundingClientRect();
    if (!t.width || !t.height || t.bottom <= 0 || t.top >= innerHeight) return;
    if (t.right <= left - GAP || t.left >= right + GAP || t.bottom <= top - GAP || t.top >= bottom + GAP) return;
    if (getComputedStyle(el).visibility === 'hidden') return;
    lift = Math.max(lift, bottom - t.top + GAP);
  });
  lift = Math.min(Math.round(lift), Math.max(0, Math.round(top - 80)));
  if (lift !== lift0) b.style.setProperty('--efc-lift', lift + 'px');
}
// Performance 2026-12-14: measured just after the next frame has been drawn (layout is then up to date, so reading it is
// free) instead of inside requestAnimationFrame, where the reads forced an extra synchronous layout (forced reflow).
const queuePlace = () => { if (!placeQueued) { placeQueued = true; requestAnimationFrame(() => setTimeout(placeBubble, 0)); } };

function sendMessage() {
  const input = $('efc-input');
  let text = input.value.replace(/\s+/g, ' ').trim();
  if (!text) return;
  const cut = text.length > MAX_INPUT;
  if (cut) text = text.slice(0, MAX_INPUT);
  // Automatic language detection on every message until the visitor picks a language manually (2026-12-14: on every
  // page; outside the original EN / ES / FR cases a clear win is needed, see detectLanguage)
  let ready = null;
  if (!manualLang) {
    const legacy = (PAGE_LANG === 'en' || PAGE_LANG === 'fr') && ['en', 'es', 'fr'].includes(currentLang);
    const d = detectLanguage(text, !legacy);
    if (d && d !== currentLang) { if (I18N[d]) setLang(d, false); else ready = ensureLang(d).then((ok) => { if (ok && !manualLang) setLang(d, false); }); }
  }
  push({ who: 'user', text });
  input.value = '';
  facts.question = text;
  extractFacts(text);
  showTyping();
  const started = Date.now();
  const found = findKind(text);
  // concrete booking questions (and questions the rules do not understand) are answered from the booking system;
  // everything else keeps the chat's own answers. Any failure → the original answer.
  (ready || Promise.resolve()).then(() => askLive(text, found)).then((live) => {
    setTimeout(() => {
      removeTyping();
      if (cut) push({ who: 'bot', kind: 'tooLong' });
      if (live) { unknownCount = 0; push({ who: 'bot', live }); return; }
      let kind = found;
      if (!kind) { unknownCount++; kind = unknownCount >= MAX_UNKNOWN ? 'unknown2' : 'unknown1'; }
      push({ who: 'bot', kind });
    }, Math.max(0, 700 + Math.random() * 500 - (Date.now() - started)));
  });
}

// ============================================
// INITIALISATION
// ============================================
function init() {
  const win = $('efc-chat-window');
  if (!win) return;
  win.setAttribute('role', 'dialog');
  $('efc-messages').setAttribute('aria-live', 'polite');
  $('efc-chat-bubble').setAttribute('aria-expanded', 'false');
  $('efc-chat-bubble').setAttribute('aria-controls', 'efc-chat-window');
  $('efc-input').setAttribute('maxlength', String(MAX_INPUT + 200));
  // Translated page: its language. English page: saved manual choice > browser language > English (as before)
  const saved = store.get('efc-lang');
  const nav = (navigator.language || navigator.userLanguage || 'en').toLowerCase();
  const navLazy = LAZY.find((l) => nav.startsWith(l));
  if (PAGE_LANG !== 'en' && I18N[PAGE_LANG]) currentLang = PAGE_LANG;
  else if (saved && I18N[saved] && store.get('efc-lang-manual') === '1') { currentLang = saved; manualLang = true; }
  else if (saved && LAZY.includes(saved) && store.get('efc-lang-manual') === '1') { currentLang = 'en'; manualLang = true; pendingLang = saved; } // its dictionary comes when the chat opens
  else { currentLang = nav.startsWith('es') ? 'es' : nav.startsWith('fr') ? 'fr' : 'en'; if (navLazy && PAGE_LANG === 'en') pendingLang = navLazy; }
  setLang(currentLang, false);

  $('efc-chat-bubble').addEventListener('click', () => toggleChat());
  // owner 2026-11-11 / 2026-12-01: every former WHATSAPP button ("CHAT WITH US", data-efc-chat-open) opens this chat assistant.
  // Delegated, so buttons added later (booking steps) work too; without JavaScript the link goes to /contact.
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('[data-efc-chat-open]') : null;
    if (!a || e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); if (!chatOpen) toggleChat(false, a); else $('efc-input').focus();
  });
  $('efc-chat-bubble').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleChat(); } });
  $('efc-close').addEventListener('click', () => toggleChat());
  LANGS.forEach((l) => { const b = $('btn-' + l); if (b) b.addEventListener('click', () => { pendingLang = null; useLang(l, true); }); });
  $('efc-send').addEventListener('click', sendMessage);
  $('efc-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendMessage(); } });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chatOpen) toggleChat(); });
  document.addEventListener('keydown', trapTab);
  FULL.addEventListener?.('change', setModal);
  // bubble position (see placeBubble): after load, on scroll / resize, and when the page layout changes
  addEventListener('scroll', queuePlace, { passive: true });
  addEventListener('resize', queuePlace, { passive: true });
  if (document.readyState === 'complete') queuePlace(); else addEventListener('load', queuePlace, { once: true });
  if ('ResizeObserver' in window) new ResizeObserver(queuePlace).observe(document.body);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(queuePlace);
  setTimeout(queuePlace, 1500);

  // Auto-open after 50 seconds of inactivity (original behaviour)
  let autoOpenTimer;
  // 2026-12-14: the script may start after the page (chat loader); the first countdown still ends 50 s after the page opened
  let firstWait = Math.max(1000, 50000 - Math.round(performance.now()));
  const resetAutoOpen = () => {
    clearTimeout(autoOpenTimer);
    autoOpenTimer = setTimeout(() => { if (!chatOpen && !history.length) toggleChat(true); }, firstWait);
    firstWait = 50000;
  };
  ['mousemove', 'scroll', 'click'].forEach((ev) => document.addEventListener(ev, resetAutoOpen, { passive: true }));
  resetAutoOpen();

  // test hook (read-only)
  window.__efcChat = { get lang() { return currentLang; }, get manual() { return manualLang; }, get open() { return chatOpen; }, get langs() { return Object.keys(I18N); }, history };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();


/* Exotic Fish Cabo, motion loader (external file: the site CSP forbids inline scripts).
   The three ?v= values are the files' own hashes, written by scripts/postbuild.mjs (files are cached for a year). */
// Motion layer (smooth scroll + fades) loads only after the page has fully loaded: zero impact on first paint / LCP.
(function () {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { document.documentElement.classList.add('efc-live'); return; }
  function go() {
    document.documentElement.classList.add('efc-live');
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/css/efc-motion.css?v=__EFC_V_MCSS__'; document.head.appendChild(l);
    var a = document.createElement('script'); a.src = '/js/lenis.min.js?v=__EFC_V_LENIS__';
    a.onload = a.onerror = function () { var b = document.createElement('script'); b.src = '/js/efc-motion.js?v=__EFC_V_MJS__'; document.body.appendChild(b); };
    document.body.appendChild(a);
  }
  // Loaded on the visitor's first gesture: nothing competes with the first render.
  var done = false, ev = ['pointerdown', 'wheel', 'touchstart', 'keydown'];
  function once(e) { if (done || (e && e.isTrusted === false)) return; done = true; ev.forEach(function (e) { removeEventListener(e, once, true); }); go(); }
  ev.forEach(function (e) { addEventListener(e, once, { capture: true, passive: true }); });
  // (no timer: visitors who never touch the page do not need the motion layer)
})();


/* Exotic Fish Cabo — two-column packed boxes (owner 2026-11-11): /fishing-calendar months and /fish-species boxes.
   Box 1 left, 2 right, 3 left… each column stacks without gaps. Desktop only; phones keep one column. Layout only. */
(function () {
  var main = document.querySelector('main[data-page="fishing-calendar"], main[data-page="fish-species"]');
  if (!main) return;
  var lists = [].slice.call(main.querySelectorAll(main.dataset.page === 'fishing-calendar' ? '.cards-from-h3.cards-h4' : '.o-sec .o-html > ul'))
    .filter(function (l) { return l.children.length > 2; });
  if (!lists.length) return;
  var cal = main.dataset.page === 'fishing-calendar';
  var UNIT = 4, GAP = 24, mq = matchMedia('(min-width: 900px)'), queued = false;
  function layout() {
    queued = false;
    lists.forEach(function (l) {
      var kids = [].slice.call(l.children);
      if (!mq.matches) { l.classList.remove('efc-masonry'); kids.forEach(function (k) { k.style.gridColumn = k.style.gridRow = ''; }); return; }
      l.classList.add('efc-masonry');
      var top = [1, 1];
      kids.forEach(function (k, i) {
        // calendar: months alternate (1 left, 2 right…); the FAQ boxes after December go to the shorter column
        var c = (cal && i >= 12) ? (top[0] <= top[1] ? 0 : 1) : i % 2, span = Math.max(1, Math.ceil((k.getBoundingClientRect().height + GAP) / UNIT));
        k.style.gridColumn = String(c + 1);
        k.style.gridRow = top[c] + ' / span ' + span;
        top[c] += span;
      });
    });
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(layout); } }
  layout();
  if ('ResizeObserver' in window) { var ro = new ResizeObserver(queue); lists.forEach(function (l) { [].forEach.call(l.children, function (k) { ro.observe(k); }); }); }
  addEventListener('resize', queue, { passive: true });
  addEventListener('load', queue);
})();
