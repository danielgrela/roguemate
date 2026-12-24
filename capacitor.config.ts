import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'io.github.danielgrela.roguemate',
  appName: 'RogueMate',
  webDir: 'dist',
  backgroundColor: '#302e2b',
  // «DARK» describe el fondo: pone los iconos de la barra de estado en claro.
  plugins: { SystemBars: { style: 'DARK' } },
}

export default config
