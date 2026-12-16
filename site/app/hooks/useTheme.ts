import { useEffect, useState } from 'react'

const KEY = 'trillion3d-docs-theme'

/** `readTheme` as the build's pages run it in their head, before the first paint: no light flash
 *  in the dark (`scripts/docs/pages.ts`). */
export const THEME_SCRIPT =
  `<script>try{var t=localStorage.getItem('${KEY}');` +
  "t=t?(t==='dark'?'dim':t):matchMedia('(prefers-color-scheme: dark)').matches?'dim':'light';" +
  'document.documentElement.dataset.theme=t}catch(e){}</script>'

function readTheme(): string {
  // The build's page (`prerender.tsx`) has no reader: the theme only shapes the switch, and the
  // page's own script sets the reader's before the first paint.
  if (typeof window === 'undefined') return 'light'
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return saved === 'dark' ? 'dim' : saved
  } catch {
    /* Storage may be unavailable in private contexts. */
  }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dim' : 'light'
}

/** The DaisyUI theme, light or dim, kept across visits; returns the switch between the two. */
export function useTheme() {
  const [theme, setTheme] = useState(readTheme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      /* The active theme still applies. */
    }
  }, [theme])
  return () => setTheme((value) => (value === 'dim' ? 'light' : 'dim'))
}
