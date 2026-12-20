'use strict';

/** Minúsculas, sin tildes, sin signos raros y con espacios simples. */
const normalize = (text) =>
    String(text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9$.,\s&']/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ¿`text` (normalizado) contiene la frase completa `phrase` (no como parte de otra palabra)? */
const containsPhrase = (text, phrase) => {
    const p = normalize(phrase);
    if (!p) return false;
    return new RegExp(`(^|\\s)${escapeRegex(p)}(?=\\s|$)`).test(text);
};

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

module.exports = { normalize, escapeRegex, containsPhrase, capitalize };
