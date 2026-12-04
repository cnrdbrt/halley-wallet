# Vita — presentación para el equipo de Slot

4 de diciembre de 2026. Para quienes encargaron el trabajo.

Vita es la capa de experiencia y de orquestación sobre una wallet que ya existe: la de ustedes, o PumaPay. Esta nota junta el negocio, lo que vimos en PumaPay, cómo armar las pantallas, y la mesa de comisiones corregida. La corrección que cambia la cuenta es esta: el retiro de USDT a una wallet externa cobra **10 dólares por operación**, no un porcentaje y no 15 dólares. El swap se liquida en los libros de Vita y el 1,2 % queda entero en la casa.

Las cifras de usuarios y de volumen son una hipótesis para conversar, no un pronóstico. El tipo de cambio de la cuenta es el dólar cripto del 4 de diciembre de 2026: **$1.750** por dólar (TN lo publicaba en $1.750,02 a las 02:00, hora de Buenos Aires). El blue vendedor estaba en $1.665 y el oficial del Banco Nación en $1.645. Usamos el cripto porque el USDT se mueve a ese precio, no al blue. A $1.750, los 10 USD del retiro son **$17.500**. La red TRC20, que hoy en Binance y en OKX sale 2 USDT, son **$3.500** y no es ganancia: se traslada.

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

**Retiro de USDT.** A una wallet externa, en TRC20, BEP20 o ERC20, mínimo 1 USDT, también con administrador. En la actividad de la cuenta hay tres retiros aprobados con comisión debitada de 42,10 USDT, 82,48 USDT y 335,96 USDT (entre 5,7 % y 7,3 % de lo debitado). Esos números no cierran con un fijo de 10 USD ni con uno de 15. Son otra escala. La mesa de Vita no los usa para proyectar: el dato corregido, el que entra en la cuenta de abajo, es **10 USD por retiro**.

**Depósito USDT por TRON.** La pantalla dice “exclusivo agentes”: el depósito directo por wallet TRON está solo para cuentas de agentes verificados. El resto vuelve a depositar en pesos.

**Transferencia entre usuarios.** PumaGO está publicado como gratis, desde la billetera en pesos, buscando por teléfono o por alias.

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

Esta es la sección que corrige la cuenta anterior. Aquella proyectaba el retiro de USDT como un 0,8 % más la red, y el escenario base (800 usuarios) daba **$3,37 millones de ingreso y $2,09 millones de margen**. Estaba corta por tres lados: el retiro no es un porcentaje, el swap tiene dos patas y las dos se quedan en Vita, y faltaban líneas que el mercado sí cobra o sí publica en cero.

### Qué cobra el mercado, y qué fija Vita

Datos de mercado leídos el 4 de diciembre de 2026, salvo donde la fuente tiene fecha propia.

| Operación | Qué publica el mercado | Qué usa Vita |
| --- | --- | --- |
| Swap ARS → USDT | Lemon y Ripio publican 0,5 % por comprar, además del precio. Belo, Buenbit y YouHodler no publican porcentaje: el costo está en la cotización. Un comparador, el 15 de octubre de 2026, veía una brecha de cerca de 0,4 % entre plataformas. | **1,2 %**, una sola línea, mostrada antes de confirmar. Se liquida en los libros de Vita. **Vita se queda el 100 %.** No se parte con la wallet de abajo y no se le suma otro 0,5 % encima. |
| Swap USDT → ARS | La misma lógica. Ripio publica 0,5 % cuando el cambio es entre cripto y pesos. Lemon, 0,5 % por vender. | **1,2 %**, también entero para Vita. Es otra pata, no el mismo volumen contado dos veces. |
| Retiro USDT a wallet externa | Binance y OKX, al 3 de diciembre de 2026, cobran **2 USDT** fijos en TRC20. Belo y Ripio publican solo la red. Lemon publica red más un servicio, visible antes de confirmar. | **10 USD por operación**, más la red trasladada (hoy 2 USDT en TRC20). El fijo es ingreso. La red no. |
| Retiro ARS a CBU/CVU | Lemon, Ripio, Belo y YouHodler publican el retiro de pesos a $0. PumaPay no muestra un porcentaje: muestra mínimo de $10.000 y aprobación de un administrador. | **0 % hasta un cupo de $100.000 por usuario por mes. 0,3 % sobre lo que pase de ese cupo.** Cada retiro lo mira un administrador. |
| Cobro por link o QR (dinero en cuenta) | Mercado Pago publica 0,8 % + IVA al instante para dinero en cuenta. Con IVA del 21 % es cerca de 0,97 %. El débito por QR está en 1,35 % + IVA; el crédito, en 5,99 % + IVA. El 0 % interoperable es promo (3 meses o 1.000 UVAs), no la tarifa de todos los días. PumaPay no publica la del link. | **0,9 % + IVA.** El 0,9 % es ingreso. El IVA no lo es. |
| Depósito de pesos con comprobante | Lemon y Ripio publican el depósito de pesos a $0. En PumaPay lo acredita un administrador contra el comprobante. | **0 % para el usuario**, igual que el mercado. El costo es la hora de mesa, no una tarifa escondida. |
| Transferencia a otro usuario | PumaGO está publicado como gratis. Lemon por $lemontag, $0. Belo entre usuarios, $0. Ripio Tag, 0 %. | **No es un porcentaje.** Cripto, fijo por red, con la base de 10 USD ya incluida: **TRC20 13 USD**, **BNB 11 USD**, **SOL 11 USD**. Se opera solo en Tron. Pesos: **400 ARS** por transferencia, sin importar el monto. |
| Depósito de USDT on-chain | En los exchanges el depósito de cripto es 0 % y la red la paga quien envía. En PumaPay el depósito directo por TRON está restringido a agentes verificados. | **0 %**, y no prometer depósito TRON al usuario común mientras la wallet de abajo lo reserve a agentes. |
| P2P, si algún día existe | Lemon publica 1 % si armás la publicación y 1,5 % si tomás la de otro. | Fuera de esta mesa. No está en el recorrido. |
| Pago de servicios | PumaPay lo anuncia sin comisión. | No es línea de ingreso. |
| Ingreso con tarjeta | PumaPay muestra un 3,99 % en una vista de prueba y aclara que no se realizan cargos. | Vita no carga ni emite tarjetas. No entra en la cuenta. |

El spread del swap, en las apps que comparan, se presenta como precio. Cómo facturar el 1,2 % y el IVA del cobro es una pregunta para el contador de Slot. En esta cuenta el IVA no se suma como ganancia.

### Lo que cuesta aprobar a mano

Una revisión de comprobante, de CBU o de destino USDT lleva unos 4 minutos si el dato está completo. Para la cuenta usamos **$12.000 la hora de mesa**, como supuesto, no como sueldo relevado. Cada revisión sale **$800**.

El swap no entra en esa cola: se liquida en los libros de Vita. La transferencia entre usuarios tampoco, si sigue siendo interna e instantánea. Sí entran el depósito con comprobante, el retiro a CBU, el retiro de USDT y el cobro, mientras sigan pendientes hasta que alguien acredita.

La red del retiro USDT (2 USDT, $3.500 a este tipo de cambio) se resta del fijo de $17.500. Quedan **$14.000 por retiro** antes de los $800 de la revisión. Neto de las dos cosas, **$13.200 por retiro externo**.

---

## 5. Volumen y resultado

Tres escenarios. El base tiene **800 usuarios activos**: gente que opera en el mes, no registros dormidos. El conservador tiene 200. El optimista, 2.500, y además opera más seguido y con tickets más altos.

Por usuario activo, en el mes, el base supone: 3 compras de 200 USDT, 2 ventas de 200 USDT, 1 retiro externo de 300 USDT, y el resto de las operaciones en los conteos de la tabla. El cupo de CBU es $100.000 por usuario que retira, no por usuario registrado.

| | Conservador | Base | Optimista |
| --- | ---: | ---: | ---: |
| Usuarios activos | 200 | 800 | 2.500 |
| Swaps ARS → USDT | 300 ops · 150 USDT | 2.400 ops · 200 USDT | 10.000 ops · 300 USDT |
| Volumen de esas compras | $78.750.000 | $840.000.000 | $5.250.000.000 |
| Ingreso (1,2 %, 100 % Vita) | $945.000 | $10.080.000 | $63.000.000 |
| Swaps USDT → ARS | 200 ops · 150 USDT | 1.600 ops · 200 USDT | 7.500 ops · 300 USDT |
| Volumen de esas ventas | $52.500.000 | $560.000.000 | $3.937.500.000 |
| Ingreso (1,2 %, 100 % Vita) | $630.000 | $6.720.000 | $47.250.000 |
| Retiros USDT | 80 ops · 200 USDT | 800 ops · 300 USDT | 5.000 ops · 400 USDT |
| Volumen retirado | $28.000.000 | $420.000.000 | $3.500.000.000 |
| Ingreso (10 USD × ops) | $1.400.000 | $14.000.000 | $87.500.000 |
| Retiros CBU | 100 ops · $12.000.000 | 600 ops · $120.000.000 | 2.500 ops · $750.000.000 |
| Usuarios que retiran por CBU | 60 | 400 | 2.000 |
| Ingreso (0,3 % sobre el cupo) | $18.000 | $240.000 | $1.650.000 |
| Cobros link / QR | 150 ops · $9.000.000 | 1.200 ops · $120.000.000 | 10.000 ops · $1.500.000.000 |
| Ingreso (0,9 %, sin IVA) | $81.000 | $1.080.000 | $13.500.000 |
| Depósitos con comprobante | 120 ops · $9.600.000 | 800 ops · $120.000.000 | 5.000 ops · $1.000.000.000 |
| Ingreso | $0 | $0 | $0 |
| Transferencias entre usuarios | 200 ops · $6.000.000 | 1.600 ops · $80.000.000 | 10.000 ops · $800.000.000 |
| Ingreso | $0 | $0 | $0 |
| **Ingreso del mes** | **$3.074.000** | **$32.120.000** | **$212.900.000** |

El depósito y la transferencia interna están en la tabla aunque dejen cero. Son flujos reales. El mercado los regala, y cobrarlos para “completar” la cuenta sería perder contra Lemon, Belo, Ripio y el propio PumaGO.

### Qué se resta

| | Conservador | Base | Optimista |
| --- | ---: | ---: | ---: |
| Red de los retiros USDT (2 USDT × ops) | $280.000 | $2.800.000 | $17.500.000 |
| Revisiones (retiro USDT, CBU, depósito, cobro) | 450 | 3.400 | 22.500 |
| Horas de mesa | 30 | 227 | 1.500 |
| Costo de mesa ($800 × revisión) | $360.000 | $2.720.000 | $18.000.000 |
| **Costo del mes** | **$640.000** | **$5.520.000** | **$35.500.000** |
| **Margen** | **$2.434.000** | **$26.600.000** | **$177.400.000** |

En el base, el swap deja **$16,8 millones** y es margen limpio: no hay red ni revisión. El retiro USDT deja **$14 millones** de fijo, y neto de red y de su propia revisión quedan **$10,56 millones**. El cobro suma $1,08 millones. El CBU, con el 0,3 % recién después del cupo, suma $240.000 y no alcanza a pagar sus propias revisiones (600 × $800 = $480.000). Conviene decirlo así: el CBU es control y servicio, no es la caja. La caja es el swap interno y el fijo de 10 USD.

### Por qué la cuenta anterior quedaba corta

El base viejo, con los mismos 800 usuarios, anotaba $3,37 millones de ingreso y $2,09 millones de margen. Medía el retiro como un 0,8 % de un volumen chico, juntaba el swap en una sola pata de $200 millones, y no separaba lo que Vita se queda entero. Solo el fijo de 10 USD, en este base, factura $14 millones antes de la red. El escenario base corregido queda en **$32,1 millones de ingreso y $26,6 millones de margen**. El conservador, con 200 usuarios y menos intensidad, ya está en el orden de aquella cuenta vieja ($3,07 millones de ingreso y $2,43 millones de margen): sirve de piso, no de plan.

Si Slot baja la intensidad del base a la mitad de operaciones, el ingreso no cae a la mitad exacta porque el cupo del CBU y la red son fijos por operación, pero el orden de magnitud sigue siendo el swap más los 10 USD, no el 0,3 % del CBU.

---

## 6. Riesgos y preguntas abiertas

**La cola de aprobación.** En el base hay 3.400 revisiones, unas 227 horas. Es poco más de una persona a tiempo completo si el dato llega bien, y bastante más si el comprobante no se lee o el CBU no cierra con el CUIT. En el optimista son 1.500 horas, del orden de nueve personas. Mientras cobro, depósito y retiros sigan pendientes de un humano, el techo del negocio es esa cola, no el 1,2 %. La pregunta es cuáles de esos casos se pueden acreditar solos cuando el dato cierra, y cuáles tienen que seguir en la mesa.

**TRON solo para agentes.** En PumaPay el depósito directo por wallet TRON está restringido a agentes verificados. Si la wallet de abajo es PumaPay, un usuario común no va a poder fondear USDT por esa red. Hay que decidir si Vita muestra esa puerta, si la esconde, o si el fondeo de USDT entra por otro lado.

**El alta nueva está cerrada en PumaPay.** La pantalla de registro dice que por ahora no se pueden crear cuentas nuevas desde la app, y manda a iniciar sesión. Si Vita envuelve esa wallet, el alta por Telegram que diseñamos no tiene dónde caer hasta que ese registro vuelva a abrir, o hasta que la wallet de abajo sea otra.

**La sesión de Telegram.** El login abre una ventana de Telegram. En un navegador de una sola pestaña, cuando esa ventana se cierra, se cae el navegador entero y la sesión no queda. Lo vimos al intentar entrar. En el teléfono del usuario, con la app de Telegram instalada, el caso es otro. Cualquier prueba automática, webview o browser que no sostenga varias pestañas y un perfil persistente va a fallar igual, y va a parecer que el alta está rota cuando el roto es el contenedor.

**El 10 USD contra lo que muestra la actividad.** Las tres comisiones debitadas en la cuenta (42 a 336 USDT) no son un fijo de 10 USD. Si esa cuenta sigue operando con esa escala, hay dos tarifas distintas en la misma casa y hay que decir cuál ve el usuario de Vita. Esta proyección usa 10 USD porque es el dato corregido de la mesa.

**Cupo y contabilidad.** El cupo de $100.000, la hora de $12.000 y los tickets por usuario son supuestos para que la cuenta se pueda rehacer. El IVA del cobro y la forma de facturar el 1,2 % quedan con el contador.
