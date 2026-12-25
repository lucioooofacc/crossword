# Eleven

Crucigrama diario en inglés, 11×11, con el formato del crucigrama de La Nación.

## Usarlo en tu computadora

    npm start

Abrí http://localhost:4711. Si falta el crucigrama de hoy o el de mañana, el servidor lo genera. No hay dependencias que instalar (Node 20 o superior).

## Publicarlo gratis con GitHub Pages

1. Subí esta carpeta a un repositorio público, en la rama `main`.
2. En Settings, Pages, elegí "GitHub Actions" como fuente.

`.github/workflows/daily.yml` genera cada tarde el crucigrama del día siguiente, corre las pruebas y publica. La web lo muestra a la medianoche de Buenos Aires.

## De dónde salen las pistas

| Tipo | Fuente |
| --- | --- |
| Actualidad | Artículos más leídos de Wikipedia en los últimos 7 días |
| Un día como hoy | Efemérides de Wikipedia |
| Definiciones, sinónimos, opuestos, frases | WordNet |
| Formas verbales, plurales, comparativos | Reglas propias y `data/irregular-verbs.txt` |
| Cultura general | `data/culture.txt`, escrito a mano |

Para sumar pistas, agregá líneas `RESPUESTA|Pista` en `data/culture.txt`. Para prohibir palabras, usá `data/blocklist.txt`. Después reconstruí el diccionario:

    node scripts/build-lexicon.mjs <carpeta dict de WordNet> <en_50k.txt>

WordNet: paquete npm `wordnet-db` 3.1. Frecuencias: `content/2018/en/en_50k.txt` de github.com/hermitdave/FrequencyWords.

## Comandos

    npm run generate                        # hoy y mañana, si faltan
    npm run generate -- 2026-12-31 --force  # una fecha puntual
    npm test

Licencias del contenido: Wikipedia CC BY-SA 4.0, WordNet (Princeton), FrequencyWords CC BY-SA 4.0.
