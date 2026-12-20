'use strict';

const DEFAULTS = require('./categories.defaults');
const CategoryModel = require('./category.model');
const MerchantRuleModel = require('./merchantRule.model');
const { AppError } = require('../../utils/http');
const { normalize } = require('../../utils/text');

const DEFAULT_KEYS = new Set(DEFAULTS.map((c) => c.key));
const slug = (name) => normalize(name).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

/** Categorías base + las del usuario. */
exports.list = async (userId) => {
    const custom = await CategoryModel.find({ user: userId }).sort({ createdAt: 1 });
    return [
        ...DEFAULTS.map((c) => ({ ...c, isDefault: true })),
        ...custom.map((c) => ({ ...c.toObject(), isDefault: false })),
    ];
};

exports.exists = async (userId, key) =>
    DEFAULT_KEYS.has(key) || Boolean(await CategoryModel.exists({ user: userId, key }));

exports.assertExists = async (userId, key) => {
    if (!(await exports.exists(userId, key))) throw new AppError(400, `La categoría "${key}" no existe.`);
};

exports.create = async (userId, { name, icon, color, type, keywords }) => {
    const key = slug(name);
    if (!key) throw new AppError(400, 'El nombre de la categoría no es válido.');
    if (await exports.exists(userId, key)) throw new AppError(409, 'Ya existe una categoría con ese nombre.');
    return CategoryModel.create({ user: userId, key, name, icon, color, type, keywords });
};

exports.update = async (userId, key, data) => {
    if (DEFAULT_KEYS.has(key)) throw new AppError(400, 'Las categorías base no se pueden editar.');
    const category = await CategoryModel.findOneAndUpdate({ user: userId, key }, data, { new: true, runValidators: true });
    if (!category) throw new AppError(404, 'No se encontró la categoría.');
    return category;
};

exports.remove = async (userId, key) => {
    if (DEFAULT_KEYS.has(key)) throw new AppError(400, 'Las categorías base no se pueden borrar.');
    const category = await CategoryModel.findOneAndDelete({ user: userId, key });
    if (!category) throw new AppError(404, 'No se encontró la categoría.');
    // Lo que estaba en esa categoría pasa a "otros" (los modelos se cargan aquí para evitar ciclos).
    const TransactionModel = require('../creditCards/models/transaction.model');
    await TransactionModel.updateMany({ user: userId, category: key }, { category: 'otros' });
    await MerchantRuleModel.deleteMany({ user: userId, category: key });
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
