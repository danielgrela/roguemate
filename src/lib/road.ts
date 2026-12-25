import { OPENINGS } from './openings.ts'

export interface Lesson {
  name: string
  /** Bando que aprende la línea: el que elige esta apertura. */
  color: 'w' | 'b'
  idea: string
  moves: string[]
}

export interface Unit {
  title: string
  lessons: Lesson[]
}

type Entry = [name: string, color: 'w' | 'b', idea: string]

// De lo más corto y común a lo más concreto. Cada apertura del libro aparece una sola vez.
const UNITS: [title: string, lessons: Entry[]][] = [
  ['Primeros pasos', [
    ['Apertura del peón de rey', 'w', 'Ocupa el centro y abre paso al alfil y a la dama con una sola jugada.'],
    ['Apertura del peón de dama', 'w', 'Ocupa el centro con un peón que la dama ya defiende.'],
    ['Partida abierta', 'b', 'Responde en el centro para que el blanco no lo tenga gratis.'],
    ['Apertura Italiana', 'w', 'Saca caballo y alfil apuntando a f7, el punto más débil del negro.'],
    ['Sistema Londres', 'w', 'Saca el alfil antes de cerrar la cadena de peones. Casi siempre se juega igual.'],
  ]],
  ['Clásicas esenciales', [
    ['Apertura Española', 'w', 'Presiona al caballo que defiende el peón de e5.'],
    ['Apertura Escocesa', 'w', 'Abre el centro pronto para sacar las piezas con libertad.'],
    ['Apertura de los cuatro caballos', 'w', 'Los cuatro caballos salen a sus mejores casillas. Sólida y fácil de recordar.'],
    ['Gambito de dama', 'w', 'Ofrece un peón lateral para desviar al que defiende el centro.'],
    ['Defensa Siciliana', 'b', 'Lucha por d4 desde un lado y evita una posición simétrica.'],
  ]],
  ['Defensas sólidas', [
    ['Defensa Francesa', 'b', 'Prepara d5 con apoyo. A cambio, el alfil de c8 tarda en salir.'],
    ['Defensa Caro-Kann', 'b', 'Prepara d5 sin encerrar el alfil de c8.'],
    ['Defensa Escandinava', 'b', 'Ataca el peón de e4 enseguida. La dama sale pronto y busca refugio en a5.'],
    ['Defensa India', 'b', 'El caballo impide e4 y deja abiertos muchos planes.'],
    ['Defensa India de rey', 'b', 'Deja el centro al blanco, enroca y luego lo golpea con e5.'],
  ]],
  ['Ataques sobre f7', [
    ['Ataque Wayward Queen', 'b', 'Aprende a frenar el mate pastor: defiende e5 y luego echa a la dama con g6.'],
    ['Defensa de los dos caballos', 'b', 'Contraataca el peón de e4 en vez de limitarte a defender.'],
    ['Dos caballos: 4.Cg5', 'w', 'Caballo y alfil atacan f7 a la vez. El negro cede un peón por actividad.'],
    ['Ataque Fegatello', 'w', 'Entrega el caballo en f7 para sacar al rey negro al centro.'],
    ['Gambito Evans', 'w', 'Regala un peón para ganar tiempo y levantar un gran centro.'],
    ['Gambito de rey', 'w', 'Ofrece el peón de f para abrir esa columna contra el rey.'],
  ]],
  ['Italiana y Española a fondo', [
    ['Italiana: Giuoco Piano', 'w', 'Desarrolla con calma y guarda la ruptura d4 para más tarde.'],
    ['Italiana: ataque central', 'w', 'Prepara d4 con c3 y ábrelo todo de inmediato.'],
    ['Defensa Húngara', 'b', 'Un alfil modesto en e7 evita las complicaciones de Cg5.'],
    ['Española: defensa Morphy', 'b', 'Pregunta al alfil con a6 y gana espacio en el flanco de dama.'],
    ['Española: variante del cambio', 'w', 'Dobla los peones negros y busca un final favorable.'],
    ['Española: defensa Berlinesa', 'b', 'Captura en e4 y devuelve el peón. Muy difícil de romper.'],
  ]],
  ['Romper por el centro', [
    ['Escocesa: variante clásica', 'b', 'Alfil y dama presionan juntos el caballo de d4.'],
    ['Gambito Escocés', 'w', 'Retrasa la captura en d4 y saca antes el alfil.'],
    ['Apertura Ponziani', 'w', 'Con c3 prepara d4, aunque ocupa la casilla del caballo.'],
    ['Apertura del centro', 'w', 'La dama recupera en d4, pero el negro gana tiempo atacándola.'],
    ['Gambito Danés', 'w', 'Entrega peones a cambio de alfiles abiertos y ataque rápido.'],
    ['Defensa Petrov', 'b', 'Devuelve el ataque al peón. Antes de capturar, echa al caballo con d6.'],
    ['Defensa Philidor', 'b', 'Sostiene e5 con un peón. Sólida, algo pasiva.'],
  ]],
  ['Vienesa y gambito de rey', [
    ['Apertura Vienesa', 'w', 'Defiende e4 con el caballo y deja libre el peón de f.'],
    ['Gambito Vienés', 'w', 'Un gambito de rey con e4 ya defendido.'],
    ['Apertura del alfil', 'w', 'El alfil apunta a f7 y d3 sostiene el centro.'],
    ['Gambito de rey aceptado', 'b', 'Toma el peón y sostenlo con g5.'],
    ['Gambito de rey rehusado', 'b', 'Ignora el peón: el alfil en c5 impide enrocar al blanco.'],
  ]],
  ['Contra la Siciliana', [
    ['Siciliana: Alapin', 'w', 'Prepara d4 para recapturar con peón y quedarse con el centro.'],
    ['Siciliana: cerrada', 'w', 'Evita abrir el centro y prepara un ataque lento contra el rey.'],
    ['Siciliana: gambito Morra', 'w', 'Da un peón por columnas abiertas y piezas activas.'],
    ['Siciliana: ataque Rossolimo', 'w', 'Desarrolla con presión y esquiva la teoría más larga.'],
  ]],
  ['Siciliana abierta', [
    ['Siciliana: Najdorf', 'b', 'El peón de a6 controla b5 y prepara e5 o b5.'],
    ['Siciliana: Dragón', 'b', 'El alfil de g7 domina la gran diagonal hasta el flanco de dama.'],
    ['Siciliana: clásica', 'b', 'Saca los dos caballos y decide después el resto.'],
    ['Siciliana: Sveshnikov', 'b', 'Echa al caballo con e5. Acepta un hueco en d5 a cambio de actividad.'],
    ['Siciliana: Taimanov', 'b', 'Estructura flexible, con c7 libre para la dama.'],
    ['Siciliana: Kan', 'b', 'Controla b5 antes de decidir dónde van las piezas.'],
  ]],
  ['Francesa y Caro-Kann a fondo', [
    ['Francesa: avance', 'b', 'Ataca la base de la cadena blanca: c5, Cc6 y Db6 contra d4.'],
    ['Francesa: cambio', 'w', 'Simplifica en una posición simétrica y tranquila.'],
    ['Francesa: Winawer', 'b', 'Clava el caballo que defiende e4.'],
    ['Francesa: clásica', 'b', 'El caballo suma otro atacante contra e4.'],
    ['Francesa: Tarrasch', 'w', 'El caballo en d2 defiende e4 y evita la clavada.'],
    ['Caro-Kann: avance', 'b', 'Saca el alfil a f5 antes de jugar e6.'],
    ['Caro-Kann: cambio', 'w', 'Coloca el alfil en d3 para que el negro no pueda usar f5.'],
    ['Caro-Kann: clásica', 'b', 'Desarrolla el alfil ganando un tiempo y retíralo a g6.'],
  ]],
  ['Otras respuestas a e4', [
    ['Escandinava moderna', 'b', 'Recupera el peón con el caballo, no con la dama.'],
    ['Defensa Pirc', 'b', 'Deja que el blanco avance y ataca su centro después.'],
    ['Defensa Moderna', 'b', 'Prioriza el alfil de g7 y retrasa el caballo.'],
    ['Defensa Alekhine', 'b', 'Invita a los peones a avanzar para convertirlos en blancos.'],
    ['Defensa Nimzowitsch', 'b', 'Un caballo temprano que saca al rival de lo conocido.'],
  ]],
  ['Gambito de dama a fondo', [
    ['Gambito de dama rehusado', 'b', 'Mantén d5, desarrolla y enroca. Lo más sólido.'],
    ['Gambito de dama: cambio', 'w', 'Fija la estructura y saca el alfil a g5.'],
    ['Defensa Tarrasch', 'b', 'Acepta un peón aislado a cambio de piezas libres.'],
    ['Gambito de dama aceptado', 'b', 'Toma el peón, no lo defiendas y golpea con c5.'],
    ['Defensa Eslava', 'b', 'Defiende d5 con c6 y saca el alfil a f5.'],
    ['Defensa Semieslava', 'b', 'Un triángulo de peones que aguanta casi todo.'],
    ['Contragambito Albin', 'b', 'Responde a un gambito con otro para tomar la iniciativa.'],
  ]],
  ['Sistemas con d4', [
    ['Sistema Colle', 'w', 'Alfil en d3 y ruptura en e4: un plan sencillo para muchas partidas.'],
    ['Gambito Blackmar-Diemer', 'w', 'Entrega el peón de e para atacar cuanto antes.'],
    ['Ataque Trompowsky', 'w', 'Molesta al caballo en la segunda jugada y evita la teoría.'],
    ['Apertura Catalana', 'w', 'El alfil de g2 presiona toda la gran diagonal.'],
    ['Defensa Holandesa', 'b', 'Controla e4 con el peón de f y busca ataque en el flanco de rey.'],
  ]],
  ['Defensas indias', [
    ['Defensa Grünfeld', 'b', 'Deja que el blanco construya el centro y atácalo con el alfil de g7.'],
    ['Defensa Nimzoindia', 'b', 'Clava el caballo de c3 para controlar e4.'],
    ['Nimzoindia: Rubinstein', 'w', 'Desarrolla con e3 y Ad3 sin miedo a los peones doblados.'],
    ['Defensa India de dama', 'b', 'El alfil de b7 vigila la casilla e4.'],
    ['Defensa Benoni', 'b', 'Cede espacio a cambio de una mayoría de peones en el flanco de dama.'],
    ['Gambito Benko', 'b', 'Da un peón por las columnas a y b.'],
    ['Gambito Budapest', 'b', 'Entrega e5 y recupéralo con el caballo desde g4.'],
  ]],
  ['Por los flancos', [
    ['Apertura Inglesa', 'w', 'Controla d5 desde el lado, como una Siciliana con blancas.'],
    ['Apertura Réti', 'w', 'Desarrolla el caballo y decide el centro después.'],
    ['Apertura Bird', 'w', 'Controla e5 con el peón de f, aunque debilita un poco al rey.'],
    ['Apertura Larsen', 'w', 'Prepara el alfil en la gran diagonal.'],
    ['Fianchetto de rey', 'w', 'Hace sitio al alfil en g2 y prepara el enroque.'],
    ['Inglesa: siciliana invertida', 'w', 'Juega una Siciliana con un tiempo de más.'],
    ['Inglesa simétrica', 'w', 'Ambos luchan por d4 y d5 desde los lados.'],
    ['Réti: gambito', 'w', 'Ataca d5 sin haber movido los peones centrales.'],
    ['Ataque indio de rey', 'w', 'La misma colocación sirve contra casi todo: g3, Ag2 y enroque.'],
  ]],
]

const moves = new Map<string, string[]>()
// Con varios órdenes de jugadas se enseña el primero, como en la biblioteca.
for (const [name, line] of OPENINGS) if (!moves.has(name)) moves.set(name, line.split(' '))

export const ROAD: Unit[] = UNITS.map(([title, lessons]) => ({
  title,
  lessons: lessons.map(([name, color, idea]) => ({ name, color, idea, moves: moves.get(name) ?? [] })),
}))

export const LESSONS: Lesson[] = ROAD.flatMap((u) => u.lessons)

/** La primera sin hacer. Lo que se practique en la biblioteca también cuenta. */
export const nextLesson = (done: ReadonlySet<string>): Lesson | undefined => LESSONS.find((l) => !done.has(l.name))
