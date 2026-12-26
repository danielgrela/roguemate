declare module 'virtual:problems' {
  /** Carpeta de los trozos dentro de la web publicada. */
  export const folder: string
  /** Nombres de los trozos, de 8 caracteres y sin separar: así ocupan menos. */
  export const names: string
  export const index: import('../lib/problemBank.ts').BankIndex
}
