'use strict';

/**
 * Categorías base. No se guardan en la base: están en código y el usuario puede
 * agregar las suyas. `keywords` las usa el parser para adivinar la categoría.
 */
module.exports = [
    { key: 'comida', name: 'Comida', icon: '🍔', color: '#F97316', type: 'expense',
        keywords: ['comida', 'almuerzo', 'desayuno', 'cena', 'refaccion', 'restaurante', 'pollo campero', 'campero', 'mcdonalds', 'burger king', 'pizza', 'tacos', 'taco', 'shuco', 'shucos', 'cafe', 'starbucks', 'barista', 'pan', 'panaderia', 'comedor', 'pedidos ya', 'uber eats', 'hugo', 'subway', 'pollo', 'helado', 'antojo', 'chuchitos', 'tamales'] },
    { key: 'super', name: 'Súper', icon: '🛒', color: '#22C55E', type: 'expense',
        keywords: ['super', 'supermercado', 'walmart', 'paiz', 'la torre', 'despensa', 'maxi despensa', 'pricesmart', 'mercado', 'abarrotes', 'tienda de barrio', 'verduras', 'frutas'] },
    { key: 'transporte', name: 'Transporte', icon: '🚗', color: '#3B82F6', type: 'expense',
        keywords: ['uber', 'taxi', 'indrive', 'bus', 'camioneta', 'transmetro', 'parqueo', 'parking', 'peaje', 'mecanico', 'taller', 'llantas', 'carro', 'moto'] },
    { key: 'gasolina', name: 'Gasolina', icon: '⛽', color: '#0EA5E9', type: 'expense',
        keywords: ['gasolina', 'gas', 'combustible', 'diesel', 'shell', 'puma', 'texaco', 'gasolinera'] },
    { key: 'servicios', name: 'Servicios', icon: '💡', color: '#EAB308', type: 'expense',
        keywords: ['luz', 'agua', 'internet', 'tigo', 'claro', 'telefono', 'celular', 'recarga', 'cable', 'eegsa', 'energuate', 'empagua', 'gas propano'] },
    { key: 'vivienda', name: 'Vivienda', icon: '🏠', color: '#A855F7', type: 'expense',
        keywords: ['renta', 'alquiler', 'casa', 'mantenimiento', 'cuota de mantenimiento', 'condominio'] },
    { key: 'salud', name: 'Salud', icon: '💊', color: '#EF4444', type: 'expense',
        keywords: ['farmacia', 'medicina', 'medicinas', 'doctor', 'medico', 'clinica', 'hospital', 'dentista', 'galeno', 'cruz verde', 'batres', 'laboratorio', 'examenes', 'seguro medico'] },
    { key: 'suscripciones', name: 'Suscripciones', icon: '📺', color: '#EC4899', type: 'expense',
        keywords: ['netflix', 'spotify', 'disney', 'hbo', 'max', 'youtube', 'icloud', 'apple', 'amazon prime', 'prime video', 'chatgpt', 'suscripcion', 'membresia', 'xbox', 'playstation'] },
    { key: 'entretenimiento', name: 'Salidas', icon: '🎉', color: '#8B5CF6', type: 'expense',
        keywords: ['cine', 'cinepolis', 'cinemark', 'concierto', 'salida', 'bar', 'chelas', 'cerveza', 'fiesta', 'juego', 'videojuego', 'boliche', 'antro', 'karaoke'] },
    { key: 'compras', name: 'Compras', icon: '🛍️', color: '#14B8A6', type: 'expense',
        keywords: ['compra', 'compras', 'amazon', 'tienda', 'cemaco', 'max distelsa', 'electronica', 'shein', 'temu', 'aliexpress'] },
    { key: 'ropa', name: 'Ropa', icon: '👕', color: '#F43F5E', type: 'expense',
        keywords: ['ropa', 'zapatos', 'tenis', 'camisa', 'playera', 'pantalon', 'zara', 'h&m', 'bershka', 'pull and bear', 'nike', 'adidas'] },
    { key: 'cuidado_personal', name: 'Cuidado personal', icon: '💈', color: '#06B6D4', type: 'expense',
        keywords: ['barberia', 'corte', 'corte de pelo', 'peluqueria', 'gimnasio', 'gym', 'perfume', 'shampoo', 'skincare'] },
    { key: 'educacion', name: 'Educación', icon: '📚', color: '#6366F1', type: 'expense',
        keywords: ['universidad', 'u', 'colegio', 'curso', 'cursos', 'libro', 'libros', 'inscripcion', 'colegiatura', 'udemy', 'platzi'] },
    { key: 'mascotas', name: 'Mascotas', icon: '🐶', color: '#84CC16', type: 'expense',
        keywords: ['veterinario', 'veterinaria', 'perro', 'gato', 'mascota', 'concentrado'] },
    { key: 'regalos', name: 'Regalos', icon: '🎁', color: '#D946EF', type: 'expense',
        keywords: ['regalo', 'regalos', 'cumpleanos', 'cumple', 'donacion', 'ofrenda', 'diezmo'] },
    { key: 'viajes', name: 'Viajes', icon: '✈️', color: '#0284C7', type: 'expense',
        keywords: ['hotel', 'vuelo', 'viaje', 'airbnb', 'hospedaje', 'boleto'] },
    { key: 'otros', name: 'Otros', icon: '📦', color: '#6B7280', type: 'expense', keywords: [] },

    { key: 'salario', name: 'Salario', icon: '💰', color: '#16A34A', type: 'income',
        keywords: ['salario', 'sueldo', 'quincena', 'nomina', 'pago de la empresa'] },
    { key: 'ingreso_extra', name: 'Ingreso extra', icon: '✨', color: '#65A30D', type: 'income',
        keywords: ['freelance', 'venta', 'vendi', 'bono', 'aguinaldo', 'bono 14', 'comision', 'propina', 'reembolso', 'devolucion'] },
];
