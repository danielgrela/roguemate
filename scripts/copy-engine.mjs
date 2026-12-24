// El motor no se versiona: se copia desde el paquete npm `stockfish` a public/engine.
// Se usa la variante «lite-single» porque pesa ~2 MB y no necesita cabeceras COOP/COEP,
// así que funciona en cualquier hosting estático y dentro de la app de Capacitor.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkg = dirname(createRequire(import.meta.url).resolve('stockfish/package.json'))
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'engine')
mkdirSync(out, { recursive: true })

for (const ext of ['js', 'wasm']) {
  const file = readdirSync(join(pkg, 'bin')).find((f) => f.endsWith(`-lite-single.${ext}`))
  if (!file) throw new Error(`No encuentro el motor lite-single (.${ext}) en el paquete stockfish`)
  copyFileSync(join(pkg, 'bin', file), join(out, `stockfish.${ext}`))
}
copyFileSync(join(pkg, 'Copying.txt'), join(out, 'LICENSE.txt'))
console.log('Motor copiado en public/engine')
