'use strict';

/**
 * Parser de gastos en español, sin IA. Entiende frases cortas como:
 *   "45 almuerzo gold"  ·  "gasté 120 de gasolina en efectivo"  ·  "20 dólares spotify"
 * Todo es puro (sin base de datos) para poder probarlo con muchas frases.
 */

const { normalize, containsPhrase, capitalize } = require('../../utils/text');

const DAY_MS = 24 * 60 * 60 * 1000;

const USD_WORDS = ['dolares', 'dolar', 'usd', 'dls', 'dolaritos', 'bucks'];
const GTQ_WORDS = ['quetzales', 'quetzal', 'q', 'gtq', 'varos', 'pesos', 'pistos', 'len', 'lenes'];
const LEADING_VERBS = [
    'gaste', 'me gaste', 'pague', 'compre', 'fui a', 'saque', 'puse', 'registrar', 'registra', 'anota', 'anotar',
    'agrega', 'agregar', 'gasto', 'gasto de', 'me cobraron', 'me pagaron', 'recibi', 'cobre', 'me depositaron', 'ingreso de', 'ingreso',
];
const CONNECTORS = new Set(['de', 'del', 'en', 'con', 'la', 'el', 'los', 'las', 'por', 'para', 'un', 'una', 'y', 'a', 'al', 'mi', 'que']);
const INCOME_PHRASES = ['me pagaron', 'cobre', 'recibi', 'me depositaron', 'ingreso', 'me cayo', 'me cayeron', 'gane', 'vendi', 'me devolvieron', 'reembolso'];
const DATE_PHRASES = [
    { phrase: 'antes de ayer', days: 2 },
    { phrase: 'anteayer', days: 2 },
    { phrase: 'antier', days: 2 },
    { phrase: 'ayer', days: 1 },
    { phrase: 'hoy', days: 0 },
];
const PAYMENT_PHRASES = [
    { method: 'cash', phrases: ['en efectivo', 'efectivo', 'cash', 'en cash'] },
    { method: 'debit', phrases: ['con tarjeta de debito', 'tarjeta de debito', 'con debito', 'en debito', 'debito'] },
    { method: 'transfer', phrases: ['por transferencia', 'transferencia', 'transferi', 'deposito', 'deposite'] },
    { method: 'credit_card', phrases: ['con tarjeta de credito', 'tarjeta de credito', 'con tarjeta', 'tarjeta', 'credito', 'con la tarjeta'] },
];
// Palabras que no sirven para distinguir una tarjeta de otra.
const GENERIC_CARD_WORDS = new Set(['tarjeta', 'credito', 'debito', 'visa', 'mastercard', 'master', 'card', 'de', 'la', 'el', 'banco', 'cuenta']);

// ---------- Montos ----------

const NUMBER_RE = /(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)/;

/** "1,200" → 1200 · "45,50" → 45.5 · "45.5" → 45.5 */
function toNumber(raw) {
    if (/,\d{3}(\D|$)/.test(raw) || /,\d{3}\./.test(raw)) return Number(raw.replace(/,/g, ''));
    return Number(raw.replace(',', '.'));
}

/**
 * Monto de un texto tipo Apple Pay o dictado: "Q 1,234.50", "$12.00", "GTQ45", "45,00 Q", "20 dólares".
 * Devuelve { amount, currency } o null.
 */
function parseAmount(input) {
    if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? { amount: input, currency: null } : null;
    const text = normalize(input);
    const match = text.match(NUMBER_RE);
    if (!match) return null;
    let amount = toNumber(match[1]);
    if (/^\s*mil\b/.test(text.slice(match.index + match[0].length))) amount *= 1000;
    if (!Number.isFinite(amount) || amount <= 0) return null;

    let currency = null;
    if (text.includes('$') || USD_WORDS.some((w) => containsPhrase(text, w))) currency = 'USD';
    else if (/(^|\s)q\s?\d/.test(text) || GTQ_WORDS.some((w) => containsPhrase(text, w))) currency = 'GTQ';
    return { amount: Math.round(amount * 100) / 100, currency };
}

// ---------- Tokens (para armar la descripción con el texto original) ----------

function tokenize(text) {
    const original = String(text || '').trim().split(/\s+/).filter(Boolean);
    return original.map((word) => ({ word, norm: normalize(word), removed: false }));
}

/** Marca como usados los tokens que forman `phrase`. Devuelve true si la encontró. */
function removePhrase(tokens, phrase) {
    const parts = normalize(phrase).split(' ').filter(Boolean);
    if (!parts.length) return false;
    for (let i = 0; i + parts.length <= tokens.length; i++) {
        if (parts.every((p, j) => !tokens[i + j].removed && tokens[i + j].norm === p)) {
            for (let j = 0; j < parts.length; j++) tokens[i + j].removed = true;
            return true;
        }
    }
    return false;
}

function buildDescription(tokens) {
    let words = tokens.filter((t) => !t.removed && t.norm);
    // Verbos de relleno al inicio ("gasté", "pagué"...)
    let changed = true;
    while (changed && words.length) {
        changed = false;
        for (const verb of LEADING_VERBS) {
            const parts = verb.split(' ');
            if (parts.every((p, j) => words[j] && words[j].norm === p)) {
                words = words.slice(parts.length);
                changed = true;
                break;
            }
        }
        while (words.length && CONNECTORS.has(words[0].norm)) {
            words = words.slice(1);
            changed = true;
        }
    }
    while (words.length && CONNECTORS.has(words[words.length - 1].norm)) words = words.slice(0, -1);
    return capitalize(words.map((t) => t.word.replace(/[.,;:!?¿¡]+$/g, '')).join(' ').trim());
}

// ---------- Partes ----------

function cardPhrases(card) {
    const phrases = new Set();
    const name = normalize(card.name);
    const alias = normalize(card.alias);
    if (name) phrases.add(name);
    if (alias) phrases.add(alias);
    for (const source of [name, alias]) {
        for (const word of (source || '').split(' ')) {
            if (word.length >= 3 && !GENERIC_CARD_WORDS.has(word) && !/^\d+$/.test(word)) phrases.add(word);
        }
    }
    // Las frases más largas primero ("gold bi" antes que "gold")
    return [...phrases].sort((a, b) => b.length - a.length);
}

/** Tarjeta mencionada en el texto (solo si es una sola). */
function findCard(text, cards) {
    const matches = [];
    for (const card of cards || []) {
        const phrase = cardPhrases(card).find((p) => containsPhrase(text, p));
        if (phrase) matches.push({ card, phrase });
    }
    if (matches.length === 1) return matches[0];
    // Si varias coinciden, gana la que coincide con la frase más larga.
    if (matches.length > 1) {
        matches.sort((a, b) => b.phrase.length - a.phrase.length);
        if (matches[0].phrase.length > matches[1].phrase.length) return matches[0];
    }
    return null;
}

function findPayment(text) {
    for (const { method, phrases } of PAYMENT_PHRASES) {
        const phrase = phrases.find((p) => containsPhrase(text, p));
        if (phrase) return { method, phrase };
    }
    return null;
}

/** Categoría: primero lo aprendido, luego palabras clave (gana la frase más larga). */
function findCategory(text, { rules = [], categories = [] }, type) {
    let best = null;
    for (const rule of rules) {
        if (rule.key && containsPhrase(text, rule.key) && (!best || rule.key.length > best.phrase.length)) {
            best = { key: rule.category, phrase: rule.key, source: 'rule', rule };
        }
    }
    if (best) return best;

    for (const category of categories) {
        if (type && category.type && category.type !== type) continue;
        for (const keyword of category.keywords || []) {
            const k = normalize(keyword);
            if (containsPhrase(text, k) && (!best || k.length > best.phrase.length)) {
                best = { key: category.key, phrase: k, source: 'keyword' };
            }
        }
    }
    return best;
}

// ---------- Principal ----------

/**
 * @param text   lo que dijo/escribió el usuario
 * @param ctx    { cards: [{_id,name,alias}], categories: [{key,name,type,keywords}], rules: [{key,category,paymentMethod,card}], now }
 */
function parseExpense(text, ctx = {}) {
    const now = ctx.now || new Date();
    const norm = normalize(text);
    const tokens = tokenize(text);

    // Monto
    const amountInfo = parseAmount(text);
    if (amountInfo) {
        const numberToken = tokens.find((t) => !t.removed && NUMBER_RE.test(t.norm));
        if (numberToken) numberToken.removed = true;
        const idx = tokens.indexOf(numberToken);
        if (tokens[idx + 1] && tokens[idx + 1].norm === 'mil') tokens[idx + 1].removed = true;
    }
    for (const w of [...USD_WORDS, ...GTQ_WORDS]) while (removePhrase(tokens, w));
    for (const t of tokens) if (/^(q|\$)\s?\d/.test(t.norm) || t.word === '$') t.removed = true;

    // Tipo
    const isIncome = INCOME_PHRASES.some((p) => containsPhrase(norm, p));
    let type = isIncome ? 'income' : 'expense';

    // Fecha
    let date = now;
    for (const { phrase, days } of DATE_PHRASES) {
        if (containsPhrase(norm, phrase)) {
            date = new Date(now.getTime() - days * DAY_MS);
            removePhrase(tokens, phrase);
            break;
        }
    }

    // Forma de pago y tarjeta
    let paymentMethod = null;
    let card = null;
    let paymentSource = 'default';
    const cardMatch = findCard(norm, ctx.cards);
    if (cardMatch) {
        paymentMethod = 'credit_card';
        card = cardMatch.card;
        paymentSource = 'explicit';
        removePhrase(tokens, cardMatch.phrase);
    }
    const payment = findPayment(norm);
    if (payment) {
        removePhrase(tokens, payment.phrase);
        if (!card) {
            paymentMethod = payment.method;
            paymentSource = 'explicit';
            if (payment.method === 'credit_card' && (ctx.cards || []).length === 1) card = ctx.cards[0];
        }
    }
    removePhrase(tokens, 'con la');

    // Categoría
    const category = findCategory(norm, ctx, isIncome ? 'income' : null);
    if (category) {
        const def = (ctx.categories || []).find((c) => c.key === category.key);
        if (def && def.type === 'income') type = 'income';
        if (!paymentMethod && category.rule && category.rule.paymentMethod) {
            paymentMethod = category.rule.paymentMethod;
            paymentSource = 'rule';
            if (category.rule.card) card = (ctx.cards || []).find((c) => String(c._id) === String(category.rule.card)) || null;
        }
    }

    const hasExtraIncome = (ctx.categories || []).some((c) => c.key === 'ingreso_extra');
    const categoryKey = category ? category.key : type === 'income' && hasExtraIncome ? 'ingreso_extra' : 'otros';
    const categoryDef = (ctx.categories || []).find((c) => c.key === categoryKey);
    const description = buildDescription(tokens) || (categoryDef ? categoryDef.name : 'Gasto');

    return {
        type,
        amount: amountInfo ? amountInfo.amount : null,
        currency: (amountInfo && amountInfo.currency) || 'GTQ',
        date,
        description,
        category: categoryKey,
        paymentMethod: paymentMethod || 'cash',
        card: card ? card._id : null,
        confidence: {
            amount: Boolean(amountInfo),
            category: category ? category.source : 'none',
            paymentMethod: paymentMethod ? paymentSource : 'default',
            card: paymentMethod !== 'credit_card' || Boolean(card),
        },
    };
}

module.exports = { parseExpense, parseAmount, findCard, findCategory };
