'use strict';

/**
 * Presupuesto vs. lo real. Puro (sin base de datos).
 *
 * - El presupuesto es el plan; los movimientos son lo que de verdad pasó.
 * - Cada gasto cae en la sección que le toca por fecha (quincenal: 1–15 y 16–fin).
 * - Dentro de la sección se asigna al renglón ligado (si se registró desde el presupuesto)
 *   o al primer renglón con la misma categoría. Si no hay, queda "sin presupuestar".
 */

const { localDay } = require('../creditCards/cardMath');

const DEFAULT_USD_RATE = 8;
const NO_CATEGORY = new Set(['', 'general', 'otros']);
const round2 = (n) => Math.round(n * 100) / 100;

/** Índice de sección para un día del mes. */
function sectionIndexFor(budget, day) {
    const count = budget.sections.length;
    if (budget.type === 'bi-weekly' && count >= 2) return day <= 15 ? 0 : 1;
    return 0;
}

function toGTQ(movement, rates) {
    if (movement.currency !== 'USD') return movement.amount;
    const rate = (movement.card && rates[String(movement.card)]) || DEFAULT_USD_RATE;
    return movement.amount * rate;
}

/**
 * @param budget     documento de presupuesto (con sections[].expenses[])
 * @param movements  movimientos del mes del presupuesto (cualquier estado)
 * @param rates      { [cardId]: exchangeRate } para convertir dólares
 */
function summarizeBudget(budget, movements, rates = {}) {
    const sections = budget.sections.map((section) => ({
        _id: section._id,
        title: section.title,
        income: section.income || 0,
        savings: section.savings || 0,
        incomeReceived: 0,
        lines: section.expenses.map((line) => ({
            _id: line._id,
            name: line.name,
            category: line.category && !NO_CATEGORY.has(String(line.category).toLowerCase()) ? line.category : null,
            planned: line.amount || 0,
            isPaid: Boolean(line.isPaid),
            matched: 0,
            movements: 0,
        })),
        unbudgeted: {},
    }));

    const lineById = new Map();
    sections.forEach((s, si) => s.lines.forEach((l) => l._id && lineById.set(String(l._id), { si, line: l })));

    for (const m of movements) {
        const amount = toGTQ(m, rates);
        const si = Math.min(sectionIndexFor(budget, localDay(m.date).d), sections.length - 1);
        const section = sections[si];

        if (m.type === 'income') {
            section.incomeReceived += amount;
            continue;
        }

        const linked = m.budgetLink && m.budgetLink.expense && lineById.get(String(m.budgetLink.expense));
        const line = linked ? linked.line : section.lines.find((l) => l.category && l.category === m.category);
        if (line) {
            line.matched += amount;
            line.movements++;
        } else {
            const key = m.category || 'otros';
            section.unbudgeted[key] = (section.unbudgeted[key] || 0) + amount;
        }
    }

    const totals = { income: 0, savings: 0, planned: 0, spent: 0, unbudgeted: 0, freeToSpend: 0, incomeReceived: 0 };

    const result = sections.map((s) => {
        const lines = s.lines.map((l) => {
            // Si se marcó pagado sin registrar el gasto (como antes), se cuenta lo planeado.
            const spent = l.movements > 0 ? l.matched : l.isPaid ? l.planned : 0;
            return {
                _id: l._id,
                name: l.name,
                category: l.category,
                planned: round2(l.planned),
                spent: round2(spent),
                remaining: round2(l.planned - spent),
                isPaid: l.isPaid,
                movements: l.movements,
            };
        });
        const planned = lines.reduce((a, l) => a + l.planned, 0);
        const spent = lines.reduce((a, l) => a + l.spent, 0);
        // Renglón pagado con su movimiento: cuenta lo que de verdad se pagó (si sobró, vuelve a lo libre).
        // Si no está pagado: se reserva lo planeado, o lo gastado si ya se pasó.
        const committed = lines.reduce((a, l) => a + (l.isPaid && l.movements > 0 ? l.spent : Math.max(l.planned, l.spent)), 0);
        const unbudgetedList = Object.entries(s.unbudgeted)
            .map(([category, amount]) => ({ category, amount: round2(amount) }))
            .sort((a, b) => b.amount - a.amount);
        const unbudgeted = unbudgetedList.reduce((a, u) => a + u.amount, 0);
        const freeToSpend = s.income - s.savings - committed - unbudgeted;

        const summary = {
            _id: s._id,
            title: s.title,
            income: round2(s.income),
            incomeReceived: round2(s.incomeReceived),
            savings: round2(s.savings),
            planned: round2(planned),
            spent: round2(spent),
            unbudgeted: round2(unbudgeted),
            unbudgetedByCategory: unbudgetedList,
            // Lo que queda libre: ingreso − ahorro − lo comprometido por renglón − lo no presupuestado.
            freeToSpend: round2(freeToSpend),
            lines,
        };
        for (const k of Object.keys(totals)) totals[k] += summary[k];
        return summary;
    });

    for (const k of Object.keys(totals)) totals[k] = round2(totals[k]);
    return { budgetId: budget._id, month: budget.month, year: budget.year, type: budget.type, totals, sections: result };
}

module.exports = { summarizeBudget, sectionIndexFor };
