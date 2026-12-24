import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: process.env.IOS_BUNDLE_ID || 'io.github.danielgrela.chessrun',
  appName: 'ChessRun',
  webDir: 'dist',
  backgroundColor: '#e2eeeb',
  // «LIGHT» describe el fondo: pone los iconos de la barra de estado en oscuro.
  plugins: { SystemBars: { style: 'LIGHT' } },
}

export default config
