import { useProfile } from '../store/profile.ts'

let ctx: AudioContext | undefined

type Note = [freq: number, at: number, length: number, type?: OscillatorType, gain?: number]

const SOUNDS = {
  move: [[190, 0, 0.07, 'triangle', 0.35]],
  capture: [[150, 0, 0.09, 'square', 0.16], [95, 0.02, 0.09, 'triangle', 0.4]],
  check: [[520, 0, 0.08, 'triangle', 0.25], [660, 0.07, 0.1, 'triangle', 0.25]],
  promote: [[440, 0, 0.08, 'triangle', 0.24], [554, 0.07, 0.09, 'triangle', 0.24], [659, 0.14, 0.16, 'triangle', 0.26]],
  power: [[392, 0, 0.08, 'sine', 0.22], [587, 0.06, 0.1, 'triangle', 0.24], [880, 0.12, 0.2, 'triangle', 0.22]],
  rewind: [[420, 0, 0.07, 'sine', 0.25], [320, 0.06, 0.07, 'sine', 0.25], [230, 0.12, 0.1, 'sine', 0.25]],
  warn: [[330, 0, 0.1, 'square', 0.1], [330, 0.15, 0.14, 'square', 0.1]],
  brilliant: [[660, 0, 0.1, 'triangle', 0.22], [880, 0.08, 0.1, 'triangle', 0.22], [1320, 0.16, 0.22, 'triangle', 0.22]],
  win: [[523, 0, 0.14, 'triangle', 0.25], [659, 0.12, 0.14, 'triangle', 0.25], [784, 0.24, 0.3, 'triangle', 0.25]],
  loss: [[300, 0, 0.18, 'triangle', 0.25], [220, 0.16, 0.32, 'triangle', 0.25]],
} satisfies Record<string, Note[]>

const HAPTICS: Partial<Record<keyof typeof SOUNDS, number | number[]>> = {
  capture: 16,
  check: [18, 30, 22],
  promote: [14, 24, 24],
  power: [20, 25, 35],
  warn: [25, 40, 25],
  brilliant: [16, 24, 16, 24, 30],
  win: [20, 40, 35],
  loss: 45,
}

export function haptic(pattern: number | number[]) {
  if (useProfile.getState().settings.haptics === false) return
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern)
    } catch {
      // Algunos navegadores bloquean vibración sin gesto previo.
    }
  }
}

export function play(name: keyof typeof SOUNDS) {
  const vib = HAPTICS[name]
  if (vib) haptic(vib)
  if (!useProfile.getState().settings.sound || typeof AudioContext === 'undefined') return
  ctx ??= new AudioContext()
  // Los navegadores móviles crean el contexto en pausa hasta el primer gesto.
  if (ctx.state === 'suspended') void ctx.resume()
  for (const [freq, at, length, type = 'sine', gain = 0.2] of SOUNDS[name] as Note[]) {
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    const t = ctx.currentTime + at
    osc.type = type
    osc.frequency.value = freq
    amp.gain.setValueAtTime(gain, t)
    amp.gain.exponentialRampToValueAtTime(0.001, t + length)
    osc.connect(amp).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + length)
  }
}
