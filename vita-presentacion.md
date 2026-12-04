# Vita — presentación para el fundador

4 de diciembre de 2026.

Vita es la capa de experiencia y de orquestación sobre una wallet que ya existe: la nuestra, o PumaPay. Esta nota junta el negocio, lo que vimos en PumaPay, cómo armar las pantallas, y la mesa de comisiones.

El cambio cobra **1 %** y queda entero en la casa. Un retiro de USDT por Tron cobra **13 USD todo incluido**: 10 de base más 3 de red. La base no se suma otra vez. Una salida en pesos cobra **400 ARS**, sin importar el monto.

Las cifras de usuarios son una hipótesis para conversar, no un pronóstico. Para pasar dólares a pesos usamos el dólar cripto del 4 de diciembre de 2026: **$1.750** (TN lo publicaba en $1.750,02 a las 02:00, hora de Buenos Aires). El blue vendedor estaba en $1.665 y el oficial del Banco Nación en $1.645.

---

## 1. El negocio

Vita no custodia y no liquida. Eso lo hace la wallet de abajo. Vita pone el recorrido, la cotización, el estado de cada pago y la mesa que acredita. Si la plata entra, queda pendiente hasta que un operador la acredita. Esa espera es el producto, no un error de pantalla.

El recorrido de trece pantallas:

1. **Bienvenida.** La puerta, con una acción para entrar o crear la cuenta.
2. **Iniciar sesión.** Quien ya tiene cuenta vuelve por acá.
3. **Crear cuenta.** El alta. La identidad es Telegram.
4. **Usuario y contraseña.** Paso del recorrido para quien ya identifica la cuenta así. No es un segundo alta al lado de Telegram. En PumaPay, además, el registro nuevo desde la app está cerrado (ver riesgos).
5. **Código de recuperación.** Se entrega una vez. Sirve si se pierde el dispositivo.
6. **Inicio.** Cuenta verificada, saludo, y dos saldos lado a lado: pesos y USDT.
7. **Historial.** Una sola lista, con pestañas o filtros.
8. **Detalle de una transacción.** Estado, montos, y qué falta si sigue pendiente.
9. **Activos.** Los saldos, con USDT como pieza principal.
10. **Ficha de Tether.** El USDT con nombre, no un renglón genérico de “cripto”.
11. **Depositar.** El selector: link de pago, o transferencia con comprobante.
12. **Swap.** Las dos puntas, ARS a USDT y USDT a ARS, cotizadas en los libros de Vita.
13. **Enviar.** A un CBU, a una wallet externa, o a otro usuario de Vita.

Las diez primeras son la cuenta. Las tres últimas son la operación. Sin esas tres, la mesa de comisiones no tiene dónde apoyarse.

---

## 2. PumaPay como referencia

Lo miramos el 4 de diciembre de 2026, con una cuenta ya abierta, sin mover fondos. Es el mapa de lo que este mercado ya espera. No es la lista de lo que Vita tiene que copiar.

**Telegram.** El ingreso es por Telegram. No hace falta inventar otro usuario para empezar.

**Swap en las dos direcciones.** ARS a USDT y USDT a ARS, con la cotización a la vista antes de confirmar. PumaPay no publica un porcentaje: el costo viaja dentro del precio.

**Cobrar con link y QR.** Se arma un link, se comparte, y se puede mostrar el QR de ese link. Quien paga no necesita cuenta. El simulador de comisiones de esa pantalla dice “próximamente”: no hay tarifario público de cobro.

**Un solo historial.** La actividad está en una lista, con la de USDT filtrable. No hay un historial por producto.

**Pesos por comprobante.** Se muestra una cuenta recaudadora (titular, CBU y CUIT) y se sube el comprobante. Un administrador aprueba. Hasta entonces no hay saldo.

**Retiro a CBU.** CBU o CVU de 22 dígitos, CUIT del titular, mínimo $10.000, y la propia pantalla dice que lo procesa un administrador.

**Retiro de USDT.** A una wallet externa, en TRC20, BEP20 o ERC20, mínimo 1 USDT, también con administrador. En la actividad de esa cuenta hay tres retiros aprobados con comisión debitada de 42,10 USDT, 82,48 USDT y 335,96 USDT (entre 5,7 % y 7,3 % de lo debitado). Esos números no son nuestra tarifa. Nosotros cobramos **13 USD todo incluido en Tron**.

**Depósito USDT por TRON.** La pantalla dice “exclusivo agentes”: el depósito directo por wallet TRON está solo para cuentas de agentes verificados. El resto vuelve a depositar en pesos.

**Transferencia entre usuarios.** PumaGO está publicado como gratis, desde la billetera en pesos, buscando por teléfono o por alias. Nosotros no copiamos ese cero: la salida en pesos cobra 400 ARS.

**Invitá y ganá.** El link abre PumaPay en Telegram y, al registrarse, la persona queda como invitada. El seguimiento, los beneficios y el programa de revendedores figuran como próximamente.

**Soporte.** Puma Bot para cuenta, pagos y transferencias, y un chat con una persona presentado como atención en línea las 24 horas.

**Passkey y autenticador.** Las dos cerraduras: el dispositivo, y el código de seis dígitos de una app autenticadora.

**Perfil.** Mail, teléfono y alias se muestran fijos. No son campos que se reescriben en cada visita.

**Registro nuevo.** En `/registro` la pantalla dice: “Registro no disponible. Por ahora no se pueden crear cuentas nuevas desde la app.”

---

## 3. Cómo armar la estructura

**Selector de depósito.** Antes de pedir datos, la persona elige: link de pago, o transferencia con comprobante. El link lo paga otro. El comprobante lo transfiere el titular y espera aprobación. Un solo botón “Depositar” obliga a adivinar.

**Un solo historial.** Swaps, cobros, depósitos y retiros en la misma lista. La fila abre el detalle.

**Más, agrupado.** Lo que no es inicio, saldo, depositar o enviar va a un menú Más, en grupos cortos: cuenta, seguridad, invitaciones, ayuda.

**Sin filas muertas.** En PumaPay hay bloques enteros en “próximamente” (simulador de comisiones, Point, suscripciones, reportes, invitados). Una fila que no abre nada enseña a no tocar. Si no está, no se lista.

Vita ya es más simple en el alta, en el código de recuperación y en el swap. Conviene no llenar eso de tours ni de pantallas de “elegí tu experiencia”.

La piel tiene que dejar de verse hecha en serie. Márgenes que no son todos iguales, una tipografía con carácter, el saldo grande y el resto chico. El tema claro, el azul y el verde de éxito se quedan. Lo que se rompe es la simetría de plantilla.

---

## 4. La mesa de comisiones

El 1 % del cambio queda en USDT. Una transferencia no es un porcentaje.

| Operación | Qué publica el mercado | Qué usamos nosotros |
| --- | --- | --- |
| Compra ARS → USDT | Lemon y Ripio publican 0,5 % por comprar, además del precio. Belo, Buenbit y YouHodler no publican porcentaje: el costo está en la cotización. | **1 %**, entero para la casa. Se liquida en los libros de Vita. |
| Venta USDT → ARS | Ripio publica 0,5 % cuando el cambio es entre cripto y pesos. Lemon, 0,5 % por vender. | **1 %**, también entero para la casa. |
| Retiro USDT | Binance y OKX, al 3 de diciembre de 2026, cobran 2 USDT fijos en TRC20. | **13 USD en TRC20, todo incluido** (10 de base + 3 de red; la red de Tron es 2,30 USD, redondeada a 3). **BNB 11 USD. SOL 11 USD.** La base de 10 no se suma otra vez. Se opera solo en Tron. |
| Mínimo de retiro cripto | PumaPay muestra 1 USDT. | **1 USDT, 2 TRX, 0,005 SOL, 0,001 BNB.** |
| Salida en pesos (a un tercero o a cuenta propia) | Lemon, Ripio, Belo y YouHodler publican el retiro de pesos a $0. PumaPay muestra mínimo de $10.000 y aprobación de un administrador, sin un porcentaje. | **400 ARS fijos**, sin importar el monto. No hay un 0,3 % ni un cupo. |
| Cobro por link o QR (dinero en cuenta) | Mercado Pago publica 0,8 % + IVA al instante. | **0,9 % + IVA.** El IVA no es ingreso. |
| Depósito de pesos con comprobante | Lemon y Ripio publican el depósito de pesos a $0. | **Sin comisión.** |
| Depósito de USDT | El que envía paga la red. En PumaPay el depósito directo por TRON está restringido a agentes. | **Sin comisión.** |
| Pago de servicios | PumaPay lo anuncia sin comisión. | No es línea de ingreso. |

Cómo facturar el 1 % y el IVA del cobro es una pregunta para nuestro contador. En esta cuenta el IVA no se suma como ganancia.

Una revisión de comprobante o de destino lleva unos 4 minutos si el dato está completo. Usamos **$12.000 la hora de mesa**, como supuesto, no como sueldo relevado. Cada revisión sale **$800**. El swap no entra en esa cola. El depósito con comprobante, la salida en pesos y el retiro de USDT sí, mientras sigan pendientes de una persona.

---

## 5. Una cuenta de ejemplo

Tomamos una cuenta real de Vita Wallet, sin ponerle nombre. Las capturas van del **29 de noviembre al 3 de diciembre de 2026**. Son cinco días con fecha, y el movimiento está el 29, el 1 y el 3. Los saldos de la pantalla estaban en cero.

**29 de noviembre**

| Operación | Monto |
| --- | --- |
| Compra | +1,13 USDT, a 1.763,46 ARS por USDT. La pata en pesos no entra en la foto |

**1 de diciembre**

| Operación | Monto |
| --- | --- |
| Depósito de cripto | +32,67 USDT |
| Venta | 33,8 USDT → 58.154,09 ARS, a 1.720,53 |
| Cuenta propia | −58.000 ARS |
| Depósito de cripto | +631,36 USDT |
| Venta | 631,36 USDT → 1.085.239,10 ARS, a 1.718,89 |
| Transferencia a un tercero | −1.000.000 ARS |
| Transferencia a un tercero | −85.000 ARS |
| Compra | 393,19 ARS → 0,22 USDT, a 1.759,60 |
| Recarga | +18.000 ARS |
| Compra | 18.000 ARS → 10,23 USDT, a 1.757,90 |
| Retiro USDT | −9,45 USDT |

**3 de diciembre**

| Operación | Monto |
| --- | --- |
| Recarga | +18.000 ARS |
| Compra | 18.000 ARS → 10,23 USDT, a 1.759,25 |
| Retiro USDT | −8,73 USDT |

En total: **4 compras, 2 ventas, 2 retiros de USDT, 2 transferencias a terceros, 1 retiro a cuenta propia, 2 recargas, 2 depósitos de cripto.** Los dos retiros superan el mínimo de 1 USDT.

---

## 6. Qué hubiera ganado la plataforma

El 1 % se toma sobre los USDT de cada cambio. Las tres salidas en pesos pagan 400 ARS cada una. Cada retiro, por Tron, paga 13 USD.

| Concepto | Resultado |
| --- | ---: |
| Seis cambios | 6,87 USDT |
| Tres salidas en pesos | 1.200 ARS |
| Dos retiros TRC20 | 26 USD |
| Recargas y depósitos de cripto | 0 |

Pasado a pesos con el precio de cada cambio y 1.750 pesos por dólar para los 26 USD, el total de esos cinco días es de unos **58.500 ARS**.

Prorrateo a 30 días, sobre cinco días con fecha: 58.500 × 30 / 5 = 351.000 ARS. Redondeado para abajo, **340.000 ARS** por mes para una cuenta de esta intensidad. No es un mes observado: el 30 de noviembre y el 2 de diciembre no muestran movimientos.

---

## 7. Ochocientos usuarios

Esa cuenta, llevada al mes y redondeada, queda cerca de 340.000 ARS. Para la base usamos un promedio más bajo: **250.000 ARS** de comisión por usuario al mes.

800 × 250.000 = **200.000.000 ARS** al mes.

Esta proyección reemplaza el escenario anterior de 32,1 millones de ingreso y 26,6 millones de margen. Aquel usaba el swap al 1,2 %, un retiro de 10 USD más una red de 2 USDT, transferencias a cero y un CBU al 0,3 %. Nada de eso sigue en la cuenta.

El promedio de 250.000 supone usuarios que operan, no registros dormidos, y queda por debajo de lo que hizo la cuenta de ejemplo. Si el promedio baja, la proyección baja en la misma proporción. No es un pronóstico.

---

## 8. Riesgos y preguntas abiertas

**La cola de aprobación.** Mientras el depósito con comprobante, la salida en pesos y el retiro de USDT sigan pendientes de una persona, el techo del negocio es esa cola, no el 1 %. Una revisión de cuatro minutos, a $12.000 la hora, sale $800. La pregunta es cuáles de esos casos se pueden acreditar solos cuando el dato cierra.

**TRON solo para agentes.** En PumaPay el depósito directo por wallet TRON está restringido a agentes verificados. Si la wallet de abajo es PumaPay, un usuario común no va a poder fondear USDT por esa red. Nosotros operamos el retiro en Tron. Hay que decidir si el fondeo de USDT entra por otro lado.

**El alta nueva está cerrada en PumaPay.** La pantalla de registro dice que por ahora no se pueden crear cuentas nuevas desde la app, y manda a iniciar sesión. Si Vita envuelve esa wallet, el alta por Telegram no tiene dónde caer hasta que ese registro vuelva a abrir, o hasta que la wallet de abajo sea otra.

**La sesión de Telegram.** El login abre una ventana de Telegram. En un navegador de una sola pestaña, cuando esa ventana se cierra, se cae el navegador entero y la sesión no queda. Lo vimos al intentar entrar. En el teléfono, con la app de Telegram, el caso es otro. Cualquier prueba automática que no sostenga varias pestañas y un perfil persistente va a fallar igual.

**Los 13 USD contra la actividad vieja.** Las tres comisiones debitadas en la cuenta de referencia (42 a 336 USDT) no son 13 USD. Si esa casa sigue cobrando esa escala, hay dos tarifas distintas y hay que decir cuál ve el usuario de Vita. Esta proyección usa 13 USD en Tron.

**Contabilidad.** El IVA del cobro y la forma de facturar el 1 % quedan con nuestro contador.
