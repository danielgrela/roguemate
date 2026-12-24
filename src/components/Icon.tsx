const PATHS = {
  rewind: 'M4 9h10a5.5 5.5 0 0 1 0 11H8M4 9l5-5M4 9l5 5',
  alert: 'M12 4v10M12 19.5v.01',
  bulb: 'M9 20h6M12 3a6.5 6.5 0 0 0-3.5 12v1.5h7V15A6.5 6.5 0 0 0 12 3Z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z',
  target: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 2v5M12 17v5M2 12h5M17 12h5',
  heart: 'M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2C20.5 15 12 20 12 20Z',
  scale: 'M6 20V12M12 20V4M18 20V9',
  plus: 'M12 5v14M5 12h14',
  gem: 'M7 4h10l4 6-9 10L3 10ZM3 10h18',
  down: 'M12 4v15M5 12l7 7 7-7',
  star: 'M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17l-5.3 3 1.1-6L3.4 9.8l6-.8Z',
  crown: 'M3.5 8l4.5 4L12 5l4 7 4.5-4-2 11h-13Z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6Z',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  more: 'M5 12v.01M12 12v.01M19 12v.01',
  lock: 'M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  skip: 'M5 6l7 6-7 6V6ZM13 6l7 6-7 6V6Z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4l3 2',
} as const
export type IconName = keyof typeof PATHS

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
