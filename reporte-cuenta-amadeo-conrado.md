# Reporte — cuenta Vita Wallet de Amadeo Conrado

4 de diciembre de 2026.

Este reporte junta lo que se leyó en las cuatro capturas de `app.vitawallet.io/dashboard` (29 de noviembre al 3 de diciembre de 2026) y la estructura de comisiones que quedó cargada para la plataforma. Los saldos de la pantalla estaban en cero. La lista se corta el 29 de noviembre, así que no es un mes cerrado: es una ventana de cinco días con movimiento (29 de noviembre, 1 y 3 de diciembre).

Las cifras de ganancia son hipotéticas. Aplican nuestras tarifas a operaciones que hizo otra billetera. No son plata cobrada.

---

## 1. Comisiones

El cambio no es un cargo aparte: es el 1% y queda en USDT. Una transferencia no es un porcentaje: es un monto fijo. La base de 10 USD del retiro de cripto ya está dentro del fijo de cada red. No se suma de nuevo.

| Operación | Tarifa |
| --- | --- |
| Compra ARS → USDT | 1% |
| Venta USDT → ARS | 1% |
| Transferencia en pesos | 400 ARS, sin importar el monto |
| Transferencia cripto TRC20 | 13 USD (10 de base + 2,30 de red Tron, redondeado a 3) |
| Transferencia cripto BNB | 11 USD (10 de base + 1 de red) |
| Transferencia cripto SOL | 11 USD (10 de base + 1 de red) |
| Mínimo de retiro | 1 USDT, 2 TRX, 0,005 SOL, 0,001 BNB |
| Recarga en pesos | Sin comisión |
| Depósito de cripto | Sin comisión |

Se opera solo en Tron. BNB y Solana están cargados y no se usan en esta cuenta. Los valores viven en `packages/shared/src/fees.ts`, junto al mínimo de retiro de `packages/shared/src/networks.ts`. El 1% del cambio es la regla `CONVERT` de 100 bps en `packages/db/prisma/seed.ts`.

---

## 2. Historial

Cuatro compras, dos ventas, dos retiros de USDT, dos transferencias a terceros, un envío a cuenta propia, dos recargas y dos depósitos de cripto.

**29 de noviembre**

| Operación | Monto |
| --- | --- |
| Compra | +1,13 USDT, a 1.763,46 ARS por USDT. La pata en pesos no entra en la foto |

**1 de diciembre**

| Operación | Monto |
| --- | --- |
| Depósito de cripto | +32,67 USDT |
| Venta | 33,8 USDT → 58.154,09 ARS, a 1.720,53 |
| Cuenta propia, Banco Coinag | −58.000 ARS |
| Depósito de cripto | +631,36 USDT |
| Venta | 631,36 USDT → 1.085.239,10 ARS, a 1.718,89 |
| Transferencia | −1.000.000 ARS a Guerra Romina Ayelen |
| Transferencia | −85.000 ARS a Paloma Aguado |
| Compra | 393,19 ARS → 0,22 USDT, a 1.759,60 |
| Recarga, transferencia bancaria | +18.000 ARS |
| Compra | 18.000 ARS → 10,23 USDT, a 1.757,90 |
| Retiro USDT | −9,45 USDT |

**3 de diciembre**

| Operación | Monto |
| --- | --- |
| Recarga, transferencia bancaria | +18.000 ARS |
| Compra | 18.000 ARS → 10,23 USDT, a 1.759,25 |
| Retiro USDT | −8,73 USDT |

Los dos retiros superan el mínimo de 1 USDT, así que los dos pagan tarifa.

---

## 3. Ganancia hipotética de esos cinco días

El 1% se toma sobre los USDT de cada cambio. Las tres salidas en pesos (las dos transferencias y la cuenta propia) pagan 400 ARS cada una. Cada retiro en Tron paga 13 USD.

| Concepto | Resultado |
| --- | ---: |
| Seis cambios | 6,87 USDT |
| Tres salidas en pesos | 1.200 ARS |
| Dos retiros TRC20 | 26 USD |
| Dos recargas y dos depósitos de cripto | 0 |

Pasado a pesos con el precio de cada cambio y 1.750 pesos por dólar para los 26 USD, el total es de unos **58.500 ARS**.

---

## 4. Prorrateo a 30 días

La ventana con fechas es de cinco días (29 de noviembre al 3 de diciembre).

58.500 × 30 / 5 = **351.000 ARS**.

Redondeado para abajo, **340.000 ARS** por mes para una cuenta de esta intensidad. Es una regla de tres sobre cinco días, no un mes observado. El 30 de noviembre y el 2 de diciembre no muestran movimientos en las capturas.

---

## 5. Ochocientos usuarios

Esta cuenta, llevada a un mes y redondeada, queda cerca de 340.000 ARS. Para la proyección de la base se usa un promedio más bajo, de **250.000 ARS** de comisiones por usuario al mes.

800 × 250.000 = **200.000.000 ARS** al mes.

Ese número supone que los ochocientos usuarios operan, no que están registrados y quietos, y que el promedio queda por debajo de lo que hizo esta cuenta en cinco días. No es un pronóstico.
