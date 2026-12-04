# Halley Premium · manual de marca

Fuente del manual de marca y sistema de diseño de Halley (reemplaza a "Halley Everyday").
Publicado como artifact: https://claude.ai/artifact/BnbQfE8MQh9i1kivukR9Lz (privado; se comparte desde el menú Compartir).

## Dónde está cada cosa

| Archivo | Qué define |
|---|---|
| `src/brand/tokens.ts` | Colores, tipografía, radios, espacios, movimiento y contrastes. Genera `TOKENS_CSS`, `TYPE_CSS` y `TOKENS_JSON`. |
| `src/brand/components.css.ts` | Componentes `hp-*` (botón, acciones rápidas, filas, tarjeta visual, conversor, barra inferior…). |
| `src/brand/content.ts` | Esencia, voz y tono, vocabulario, formatos es-AR, comparación con Fiwind, correcciones e inventario de las 32 rutas de `apps/web`. También arma el contexto que recibe Claude. |
| `src/screens/` | Pantallas de ejemplo (Inicio, Revisá el pago, Cambiar, Tarjeta) armadas solo con el sistema. |
| `src/ui/ClaudeTools.tsx` | Chat del manual, revisor de voz y auditor de capturas (capacidad `sample` del artifact). |
| `manual-halley.html` | Build listo para publicar. |

## Compilar y publicar

```bash
pnpm install
pnpm exec tsc -p tsconfig.app.json --noEmit
pnpm exec parcel build index.html --dist-dir dist --no-source-maps
pnpm exec html-inline dist/index.html > bundle.html
python3 scripts/postprocess.py   # genera manual-halley.html
```

El artifact se publica con `capabilities: {"sample": {}}` para que Claude funcione dentro del manual.
