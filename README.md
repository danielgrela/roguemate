# ChessRun

Ajedrez de verdad con progresión de roguelike. Juegas contra Stockfish ajustado al ELO que quieras, ganas puntos por jugar bien y los gastas en poder rebobinar, recibir avisos antes de meter la pata o leerle la mente al rival.

Todo funciona en tu dispositivo: sin cuentas, sin servidor y, una vez cargado, sin conexión.

![Escalada: un peón sube una escalera de ocho peldaños, con un rival en cada uno](docs/escalada.jpg)

## Qué tiene

Cuatro secciones y una sola cosa por pantalla.

- **Jugar.** En la *escalada* llevas un peón por ocho peldaños. En cada uno eliges rival: el tranquilo o el que trae condiciones (contrarreloj, sin ayudas, con un caballo menos) y más puntos. Ganar da una reliquia; perder, una vida menos. Hay jefes en los peldaños 4 y 8. En el *roguelike* las rondas no se acaban: reúnes objetos que cambian la partida y gastas el oro entre combates. En la *partida normal* eliges el nivel del rival, con o sin reloj, o jugáis dos en el mismo tablero.
- **Jugadas.** Un camino de lecciones que enseña cada apertura en tres pasos (mirar, repetir con ayuda y repetir de memoria) y una biblioteca para consultarlas todas libremente, con finales para resolver contra el motor.
- **Mejoras.** Ayudas como Rebobinar, Sexto sentido, Pista o Telepatía, que se compran con puntos; la colección de objetos del roguelike y los colores del tablero. En la partida solo ves las ayudas que llevas.
- **Perfil.** Tu nivel, tus partidas y el repaso de tus errores, que vuelven como ejercicios hasta que encuentras la jugada buena. También la racha de tres minutos, los logros y los ajustes, con el modo oscuro.

Cada partida se puede analizar: precisión, gráfica de ventaja, variantes del motor y clasificación de las jugadas (brillante, genial, mejor, libro, imprecisión, error, omisión, error grave…). También puedes probar tus propias variantes e importar un PGN o una posición FEN.

![Análisis de una partida](docs/analisis.jpg)

## Instalación

Necesitas [Node.js](https://nodejs.org) 22.18 o posterior.

```bash
git clone https://github.com/danielgrela/roguemate.git
cd roguemate
npm install
npm run dev
```

Abre la dirección que aparece en la terminal. El motor no está en el repositorio: llega con `npm install` (paquete [`stockfish`](https://www.npmjs.com/package/stockfish)) y se copia solo a `public/engine`. La descarga ronda los 200 MB porque el paquete trae todas las variantes; el juego usa solo la ligera, de 2 MB.

Para una versión de producción:

```bash
npm run build
npm run preview
```

`dist/` es una web estática que puedes subir a cualquier hosting, también a una subcarpeta.

## En el móvil

<img src="docs/movil.jpg" alt="La escalada en un móvil" width="260">

**Como web instalable.** Publica `dist/` con HTTPS, ábrela en el móvil y elige «Añadir a pantalla de inicio». El flujo `Publicar en GitHub Pages` lo hace por ti: activa Pages con origen «GitHub Actions» en los ajustes del repositorio y lánzalo desde la pestaña Actions.

**Como app de Android.** Con el SDK de Android y JDK 21 o posterior:

```bash
npm run build
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

El APK queda en `android/app/build/outputs/apk/debug/`. Si no tienes el SDK, el flujo `APK de Android` lo compila en GitHub y lo deja como artefacto.

**En iOS** debería funcionar con `@capacitor/ios` y un Mac con Xcode, pero no está probado.

## Cómo se calculan las cosas

**Clasificación de jugadas.** Cada evaluación se convierte en probabilidad de ganar y se mide cuánta pierde la jugada: menos de 2 puntos es excelente, hasta 5 buena, hasta 10 imprecisión, hasta 20 error y, a partir de ahí, error grave. Es *genial* si era la única buena, y *brillante* si además entrega una pieza sin que la partida estuviera ya ganada. Son criterios propios: no coinciden siempre con los de otras webs.

**Puntos.** Se suman los de cada jugada (25 una brillante, 10 una genial, 3 la mejor…) y los del resultado, y se multiplican según el ELO del rival y lo lejos que esté del tuyo. Con la partida decidida solo puntúan las jugadas geniales y brillantes, y una jugada soplada por la pista no da nada.

**ELO del rival.** Desde 1320 se usa el limitador de Stockfish. Por debajo no existe, así que el juego baja la profundidad, elige entre varias jugadas con cierto azar y a veces se despista. Es una aproximación; `npm run calibrate` enfrenta unos niveles con otros para comprobar que la escala se sostiene.

## Desarrollo

```bash
npm test
npm run typecheck
npm run calibrate -- 40
```

| Carpeta | Contenido |
| --- | --- |
| `src/lib` | Reglas sin interfaz: motor, clasificación, aperturas, puntos y escalada |
| `src/store` | Partida en curso y progreso, guardados en `localStorage` |
| `src/screens`, `src/components` | Interfaz en React |
| `scripts` | Copia del motor y calibración |

Las mejoras, reliquias, condiciones y rivales están en `src/lib/rogue.ts`; añadir una reliquia nueva empieza ahí.

## Licencia y créditos

[GPL-3.0](LICENSE), la misma de las piezas principales que usa:

- [Stockfish](https://stockfishchess.org) y su versión para navegador, [stockfish.js](https://github.com/nmrugg/stockfish.js)
- [Chessground](https://github.com/lichess-org/chessground), el tablero de Lichess
- [chess.js](https://github.com/jhlywa/chess.js) para las reglas (BSD-2-Clause)
- La letra [Gabarito](https://github.com/naipefoundry/gabarito) (OFL)

Las piezas, los iconos y la escalera están dibujados para este proyecto.

ChessRun no tiene relación con Chess.com ni con Lichess.
