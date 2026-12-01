import type { ReactNode } from 'react'

const paths: Record<string, ReactNode> = {
  overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
  receiving: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 16v4h14v-4"/></>,
  processing: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/></>,
  dispatch: <><path d="M12 21V9m0 0 4 4m-4-4-4 4"/><path d="M5 8V4h14v4"/></>,
  inventory: <><path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5z"/><path d="m4.5 7.8 7.5 4.4 7.5-4.4M12 12.2V21"/></>,
  warehouse: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></>,
  users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4V20"/><circle cx="10" cy="7.5" r="3.5"/><path d="M20 20v-1.5a4 4 0 0 0-3-3.9M16 4.2a3.5 3.5 0 0 1 0 6.7"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
  bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.7 1.5c-.9 1-2.2 1.3-2.2 3M12 17.5h.01"/></>,
  box: <><path d="m4 7 8-4 8 4v10l-8 4-8-4z"/><path d="m4.5 7.2 7.5 4 7.5-4M12 11.2V21"/></>,
  close: <><path d="m18 6-12 12M6 6l12 12"/></>,
  collapse: <><path d="m14.5 5-7 7 7 7"/><path d="M20 5v14"/></>,
  expand: <><path d="m9.5 5 7 7-7 7"/><path d="M4 5v14"/></>,
}

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.box}</svg>
}
