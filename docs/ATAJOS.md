# Atajos de iOS para registrar gastos sin abrir la app

Cuatro Atajos, todos gratis y sin cuenta de Apple Developer:

1. **Apple Pay automático**: cada pago con Apple Pay se registra solo.
2. **Registrar gasto**: lo dictás ("45 almuerzo con la gold") con doble toque atrás o con Siri.
3. **¿Cuánto me queda?**: Siri te dice el pisto para gastar de la quincena y lo que te falta pagar del presupuesto.
4. **Mi tarjeta**: "cuánto me queda en la gold" o "cuotas de la gold" → disponible o cuotas de esa tarjeta.

> Los nombres de las acciones pueden variar un poco según la versión de iOS. Entre paréntesis va el nombre en inglés por si tu iPhone está en inglés.

## Antes de empezar

1. En la app: **Ajustes → Atajos → Crear llave**. Copiala (empieza con `fin_`). Solo se muestra una vez.
2. Tu dirección de la API es: **`https://finanzas-web-hazel.vercel.app/api/v1`** (en la app: Ajustes → Atajos → Copiar URL).
3. **Para que Apple Pay reconozca tus tarjetas**: en la app, editá cada tarjeta y poné como **alias** el nombre que tiene en Wallet (ej. "Gold", "Visa BI"). Si la tarjeta no coincide, el pago queda "por revisar" y lo corregís con un toque; la app aprende para la próxima.

En todos los Atajos se usa la acción **Obtener contenido de URL** (*Get Contents of URL*) con:

- **Método**: el que diga cada Atajo.
- **Encabezados** (*Headers*): `X-Api-Key` = tu llave `fin_…`
- **Cuerpo de la solicitud** (*Request Body*): **JSON**.

La respuesta siempre trae `message` con un texto listo para mostrar (ej. `✅ Gasto de Q45.00 · Comida · Gold BI`).

---

## 1. Apple Pay automático

1. Abrí **Atajos → Automatización → +** (o "Nueva automatización").
2. Elegí **Transacción** (*Transaction*, sección Wallet). Requiere iOS 17 o más nuevo.
3. Elegí las tarjetas (o todas) y marcá **Ejecutar inmediatamente** (*Run Immediately*). Desactivá "Notificar al ejecutar" si no querés el aviso de iOS.
4. Acciones:
   1. **Obtener contenido de URL**
      - URL: `https://finanzas-web-hazel.vercel.app/api/v1/capture/apple-pay`
      - Método: **POST**
      - Encabezado: `X-Api-Key` = tu llave
      - Cuerpo JSON:
        | Clave | Tipo | Valor |
        |---|---|---|
        | `amount` | Texto | variable **Importe** (*Amount*) de la Entrada del atajo |
        | `merchant` | Texto | variable **Comercio** (*Merchant*) |
        | `card` | Texto | variable **Tarjeta** (*Card* / *Card or Pass*) |
   2. **Obtener valor del diccionario** (*Get Dictionary Value*): clave `message`.
   3. **Mostrar notificación** (*Show Notification*) con ese valor.

Tip: para elegir la variable, tocá el campo → "Entrada del atajo" (*Shortcut Input*) → tocá la variable y elegí la propiedad (Importe, Comercio, Tarjeta).

Solo detecta pagos hechos **con Apple Pay** (iPhone o reloj), no cuando pasás la tarjeta física.

---

## 2. Registrar gasto (voz o texto)

1. **Atajos → + (nuevo atajo)**, nombralo **"Registrar gasto"** (ese nombre es el que le decís a Siri).
2. Acciones:
   1. **Solicitar entrada** (*Ask for Input*), tipo Texto, pregunta: "¿Qué gasto?". Con Siri te lo pregunta en voz y le respondés hablando; desde el atajo podés escribir o dictar con el micrófono del teclado.
      - No uses **Dictar texto**: con Siri responde "tienes que continuar desde la app".
   2. **Obtener contenido de URL**
      - URL: `https://finanzas-web-hazel.vercel.app/api/v1/capture/text`
      - Método: **POST**
      - Encabezado: `X-Api-Key` = tu llave
      - Cuerpo JSON: `text` (Texto) = la variable **Entrada proporcionada**
   3. **Obtener valor del diccionario**: clave `message`.
   4. **Mostrar notificación** con ese valor.
3. **Doble toque atrás**: Ajustes → Accesibilidad → Tocar → **Toque atrás** (*Back Tap*) → Toque doble → elegí "Registrar gasto".
4. **Siri**: decí "Oye Siri, registrar gasto", te pregunta "¿Qué gasto?" y le decís el gasto.

Ejemplos que entiende:

- `45 almuerzo con la gold`
- `gasté 120 de gasolina en efectivo`
- `20 dólares spotify`
- `ayer 60 uber`
- `pagué 350 de luz con débito`
- `me pagaron 4500 de salario` (ingreso)

Si no decís cómo pagaste, se registra como **efectivo**. Si no reconoce la categoría o la tarjeta, queda **por revisar** en la app.

---

## 3. ¿Cuánto me queda?

1. Nuevo atajo llamado **"Cuánto me queda"**.
2. Acciones:
   1. **Obtener contenido de URL**
      - URL: `https://finanzas-web-hazel.vercel.app/api/v1/capture/remaining`
      - Método: **GET**
      - Encabezado: `X-Api-Key` = tu llave
   2. **Obtener valor del diccionario**: clave `message`.
   3. **Leer texto** (*Speak Text*) o **Mostrar resultado** (*Show Result*).
3. "Oye Siri, cuánto me queda" → "Para la segunda quincena de diciembre tenés Q400.00 de pisto para gastar. Te falta pagar 2 cosas: Q1,300.00."

Es la misma cuenta del presupuesto (ingreso − gastos del presupuesto − ahorro). No cuenta los gastos sueltos.

---

## 4. Mi tarjeta (disponible y cuotas)

1. Nuevo atajo llamado **"Mi tarjeta"**.
2. Acciones:
   1. **Solicitar entrada** (*Ask for Input*), tipo Texto, pregunta: "¿Qué tarjeta?" (no uses Dictar texto: no funciona con Siri).
   2. **Obtener contenido de URL**
      - URL: `https://finanzas-web-hazel.vercel.app/api/v1/capture/card`
      - Método: **POST**
      - Encabezado: `X-Api-Key` = tu llave
      - Cuerpo JSON: `text` (Texto) = la variable **Entrada proporcionada**
   3. **Obtener valor del diccionario**: clave `message`.
   4. **Leer texto** (*Speak Text*).
3. Siri solo reconoce el **nombre del atajo**, no frases con datos. Decí "Oye Siri, mi tarjeta", te pregunta "¿Qué tarjeta?" y respondés una de estas:
   - `cuánto me queda en la gold` → "Tu Visa BI Gold tiene Q3,190.17 disponibles de Q4,800.00. Llevás 34% usado y pagás el 1 de enero."
   - `cuotas de la gold` → cuánto debés en cuotas, cada plan con lo que falta, cuánto te toca pagar ahora y el disponible para cuotas.
   - `todas` (o cualquier cosa sin nombre de tarjeta) → el disponible de todas tus tarjetas. `cuotas` solo → las cuotas de todas.

Reconoce la tarjeta por su nombre o su alias (Tarjetas → Editar). Si no la reconoce, te dice cuáles tenés.

---

## Si algo falla

| Mensaje | Qué hacer |
|---|---|
| "La llave del Atajo no es válida" | Generá otra en Ajustes y pegala en todos los Atajos. |
| "No entendí el monto" | Decí el número primero: "45 almuerzo". |
| El pago quedó "por revisar" | Abrí la app → Movimientos → Por revisar, corregí y confirmá. La próxima vez lo hace solo. |
| No llega nada | Revisá la URL (debe terminar en `/api/v1/...`) y que el encabezado se llame exactamente `X-Api-Key`. |
