import type { ReactNode } from 'react'

// Distinct glyphs per concept so navigation/actions are recognisable by shape,
// not just label: staff (one person + badge) vs users (a group), inventory
// (stock list) vs box (a parcel), home vs warehouse, clock vs processing.
const paths = {
  overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
  home: <><path d="m4 11 8-7 8 7"/><path d="M6.5 9.5V20h11V9.5"/><path d="M10 20v-5h4v5"/></>,
  receiving: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 16v4h14v-4"/></>,
  processing: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></>,
  dispatch: <><path d="M12 21V9m0 0 4 4m-4-4-4 4"/><path d="M5 8V4h14v4"/></>,
  inventory: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M8.5 10h7M8.5 14h7M8.5 18h4"/></>,
  warehouse: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></>,
  staff: <><circle cx="10" cy="7" r="3.5"/><path d="M4 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"/><rect x="15.5" y="13.5" width="5" height="6.5" rx="1"/><path d="M17.2 16.5h1.6"/></>,
  users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4V20"/><circle cx="10" cy="7.5" r="3.5"/><path d="M20 20v-1.5a4 4 0 0 0-3-3.9M16 4.2a3.5 3.5 0 0 1 0 6.7"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.7 1.5c-.9 1-2.2 1.3-2.2 3M12 17.5h.01"/></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><circle cx="12" cy="15.5" r="1.4"/><path d="M12 16.9v1.6"/></>,
  check: <><path d="m4.5 12.5 5 5 10-11"/></>,
  chevron: <><path d="m6 9.5 6 6 6-6"/></>,
  'chevron-down': <><path d="m6 9.5 6 6 6-6"/></>,
  'chevron-up': <><path d="m6 14.5 6-6 6 6"/></>,
  'chevron-left': <><path d="m14.5 6-6 6 6 6"/></>,
  'chevron-right': <><path d="m9.5 6 6 6-6 6"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/><path d="M12 3.8v1M12 19.2v1M3.8 12h1M19.2 12h1"/></>,
  settings: <><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M18.4 5.6l-1.9 1.9M7.5 16.5l-1.9 1.9"/></>,
  scan: <><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M4 12h16"/></>,
  box: <><path d="m4 7 8-4 8 4v10l-8 4-8-4z"/><path d="m4.5 7.2 7.5 4 7.5-4M12 11.2V21"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  collapse: <><path d="m14.5 5-7 7 7 7"/><path d="M20 5v14"/></>,
  expand: <><path d="m9.5 5 7 7-7 7"/><path d="M4 5v14"/></>,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof paths

// `name` stays a plain string so existing dynamic callers (nav items etc.)
// keep working unchanged; unknown names fall back to the box glyph.
export function Icon({ name, size = 18 }: { name: IconName | (string & {}); size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{(paths as Record<string, ReactNode>)[name] || paths.box}</svg>
}
