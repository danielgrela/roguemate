export interface ShareCardData {
  title: string
  subtitle: string
  stats: { label: string; value: string }[]
  footer?: string
}

/** Genera una tarjeta PNG en local (<canvas>) y la comparte o descarga sin servidor. */
export async function shareVictoryCard(data: ShareCardData): Promise<'shared' | 'downloaded'> {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 520
  const ctx = canvas.getContext('2d')!

  const grad = ctx.createLinearGradient(0, 0, 900, 520)
  grad.addColorStop(0, '#1e2742')
  grad.addColorStop(1, '#304368')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 900, 520)

  // Detalle decorativo de tablero en la esquina
  ctx.fillStyle = '#ffffff0d'
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if ((r + c) % 2 === 0) ctx.fillRect(660 + c * 56, 36 + r * 56, 56, 56)
    }
  }

  ctx.fillStyle = '#ffc857'
  ctx.font = '700 24px sans-serif'
  ctx.fillText('CHESSRUN', 56, 74)

  ctx.fillStyle = '#ffffff'
  ctx.font = '800 58px sans-serif'
  ctx.fillText(data.title, 56, 154)

  ctx.fillStyle = '#c9d4f0'
  ctx.font = '500 28px sans-serif'
  ctx.fillText(data.subtitle, 56, 206)

  const cols = Math.min(3, Math.max(1, data.stats.length))
  const cardW = (788 - (cols - 1) * 20) / cols
  data.stats.slice(0, 3).forEach((st, i) => {
    const x = 56 + i * (cardW + 20)
    const y = 258
    ctx.fillStyle = '#ffffff14'
    ctx.beginPath()
    ctx.roundRect(x, y, cardW, 134, 22)
    ctx.fill()

    ctx.fillStyle = '#b4c0e0'
    ctx.font = '600 20px sans-serif'
    ctx.fillText(st.label, x + 24, y + 46)

    ctx.fillStyle = '#ffffff'
    ctx.font = '800 42px sans-serif'
    ctx.fillText(st.value, x + 24, y + 102)
  })

  if (data.footer) {
    ctx.fillStyle = '#ffc857'
    ctx.font = '600 22px sans-serif'
    ctx.fillText(data.footer, 56, 464)
  }

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'))
  if (!blob) throw new Error('No se pudo generar la imagen.')

  const file = new File([blob], 'chessrun-victoria.png', { type: 'image/png' })
  if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: data.title, text: data.subtitle })
    return 'shared'
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `chessrun-${new Date().toISOString().slice(0, 10)}.png`
  a.click()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
