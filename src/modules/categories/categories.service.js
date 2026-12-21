'use strict';

const DEFAULTS = require('./categories.defaults');
const CategoryModel = require('./category.model');
const MerchantRuleModel = require('./merchantRule.model');
const { AppError } = require('../../utils/http');
const { normalize } = require('../../utils/text');

const DEFAULT_BY_KEY = new Map(DEFAULTS.map((c) => [c.key, c]));
const FALLBACK = 'otros'; // aquí cae lo que no tiene categoría: no se puede eliminar
const slug = (name) => normalize(name).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

/** Todas: base (con los cambios del usuario) + propias. Las eliminadas vienen con `hidden: true`. */
exports.list = async (userId) => {
    const saved = await CategoryModel.find({ user: userId }).sort({ createdAt: 1 }).lean();
    const byKey = new Map(saved.map((c) => [c.key, c]));
    return [
        ...DEFAULTS.map((c) => ({ hidden: false, ...c, ...byKey.get(c.key), isDefault: true })),
        ...saved.filter((c) => !DEFAULT_BY_KEY.has(c.key)).map((c) => ({ hidden: false, ...c, isDefault: false })),
    ];
};

/** Las que se usan para adivinar: sin eliminadas, y el nombre que puso el usuario también cuenta como palabra clave. */
exports.listForCapture = async (userId) =>
    (await exports.list(userId))
        .filter((c) => !c.hidden)
        .map((c) => (c.user && c.key !== FALLBACK ? { ...c, keywords: [...(c.keywords || []), c.name] } : c));

// Las eliminadas también existen: un movimiento viejo se puede editar sin perder su categoría.
exports.exists = async (userId, key) =>
    DEFAULT_BY_KEY.has(key) || Boolean(await CategoryModel.exists({ user: userId, key }));

exports.assertExists = async (userId, key) => {
    if (!(await exports.exists(userId, key))) throw new AppError(400, `La categoría "${key}" no existe.`);
};

const assertNameFree = (all, name, exceptKey) => {
    if (all.some((c) => !c.hidden && c.key !== exceptKey && normalize(c.name) === normalize(name))) {
        throw new AppError(409, 'Ya existe una categoría con ese nombre.');
    }
};

/** Guarda cambios; si es una base, la primera vez copia sus datos al documento del usuario. */
const save = async (userId, key, data) => {
    const base = DEFAULT_BY_KEY.get(key);
    const onInsert = {};
    if (base) for (const [k, v] of Object.entries(base)) if (k !== 'key' && !(k in data)) onInsert[k] = v;
    const category = await CategoryModel.findOneAndUpdate(
        { user: userId, key },
        { $set: data, $setOnInsert: onInsert },
        { new: true, runValidators: true, upsert: Boolean(base), setDefaultsOnInsert: true }
    );
    if (!category) throw new AppError(404, 'No se encontró la categoría.');
    return { ...category.toObject(), isDefault: Boolean(base) };
};

exports.create = async (userId, { name, icon, color, type = 'expense', keywords }) => {
    const base = slug(name);
    if (!base) throw new AppError(400, 'El nombre de la categoría no es válido.');
    const all = await exports.list(userId);
    assertNameFree(all, name);

    // Si la había eliminado, vuelve la misma (con su historial).
    const removed = all.find((c) => c.hidden && c.type === type && normalize(c.name) === normalize(name));
    if (removed) {
        const data = { name, hidden: false };
        for (const [k, v] of Object.entries({ icon, color, keywords })) if (v !== undefined) data[k] = v;
        return save(userId, removed.key, data);
    }

    // La clave puede estar ocupada por una que se renombró.
    const taken = new Set(all.map((c) => c.key));
    let key = base;
    for (let n = 2; taken.has(key); n++) key = `${base.slice(0, 36)}_${n}`;
    const category = await CategoryModel.create({ user: userId, key, name, icon, color, type, keywords });
    return { ...category.toObject(), isDefault: false };
};

exports.update = async (userId, key, data) => {
    if (data.type && DEFAULT_BY_KEY.has(key)) throw new AppError(400, 'El tipo de esta categoría no se puede cambiar.');
    if (data.name !== undefined) {
        if (!slug(data.name)) throw new AppError(400, 'El nombre de la categoría no es válido.');
        assertNameFree(await exports.list(userId), data.name, key);
    }
    return save(userId, key, data);
};

/**
 * Elimina: deja de ofrecerse y de adivinarse. Los movimientos viejos no cambian y se puede restaurar.
 * Una propia que nunca se usó se borra de verdad.
 */
exports.remove = async (userId, key) => {
    if (key === FALLBACK) throw new AppError(400, 'Esta categoría no se puede eliminar: ahí cae lo que no tiene categoría.');
    if (!DEFAULT_BY_KEY.has(key)) {
        // Los modelos se cargan aquí para evitar ciclos.
        const TransactionModel = require('../creditCards/models/transaction.model');
        const BudgetModel = require('../budgets/budgets.model');
        const [inMovements, inBudgets] = await Promise.all([
            TransactionModel.exists({ user: userId, category: key }),
            BudgetModel.exists({ user: userId, 'sections.expenses.category': key }),
        ]);
        if (!inMovements && !inBudgets) {
            const deleted = await CategoryModel.findOneAndDelete({ user: userId, key });
            if (!deleted) throw new AppError(404, 'No se encontró la categoría.');
            await MerchantRuleModel.deleteMany({ user: userId, category: key });
            return;
        }
    }
    await save(userId, key, { hidden: true });
};

exports.restore = async (userId, key) => {
    const all = await exports.list(userId);
    const category = all.find((c) => c.key === key);
    if (!category) throw new AppError(404, 'No se encontró la categoría.');
    assertNameFree(all, category.name, key);
    return save(userId, key, { hidden: false });
};

// ---------- Aprendizaje ----------

/** Clave que se aprende de un movimiento: el comercio, o la descripción si es corta. */
const learningKey = ({ merchant, description }) => {
    if (merchant) return normalize(merchant);
    const d = normalize(description);
    return d && d.split(' ').length <= 3 ? d : null;
};
exports.learningKey = learningKey;

/** Recuerda la categoría (y forma de pago) que el usuario eligió para este comercio. */
exports.learn = async (userId, movement) => {
    const key = learningKey(movement);
    if (!key || !movement.category || movement.category === 'otros') return;
    await MerchantRuleModel.updateOne(
        { user: userId, key },
        {
            $set: {
                category: movement.category,
                paymentMethod: movement.paymentMethod || null,
                card: movement.card || null,
                updatedAt: new Date(),
            },
            $inc: { hits: 1 },
        },
        { upsert: true }
    );
};

exports.rulesFor = (userId) => MerchantRuleModel.find({ user: userId });
