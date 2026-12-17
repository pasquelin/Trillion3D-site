import { useState } from 'react'
import { useWords } from '../i18n.ts'
import type { ReactNode } from 'react'
import type { Locale } from '../../content/locale.ts'
import { Button } from './Button.tsx'

/** Copies `text` to the clipboard. A page without the clipboard API (one served over plain HTTP)
 *  rejects like a refused copy, instead of throwing in the click. */
export const writeClipboard = async (text: string) => navigator.clipboard.writeText(text)

/** Copying to the clipboard, and its outcome for a status line: `copied` once the text is copied,
 *  or the failure. Each copy also resolves to its own outcome, `true` once copied. */
export function useCopy(locale: Locale) {
  const [status, setStatus] = useState('')
  const t = useWords(locale)
  const copy = (text: string, copied: string) =>
    writeClipboard(text).then(
      () => {
        setStatus(copied)
        return true
      },
      () => {
        setStatus(t('code.copyFailed'))
        return false
      },
    )
  return [status, copy] as const
}

/** Shared code chrome for both read-only snippets and the editable code primitive. */
interface CodeSurfaceProps {
  code: string
  locale: Locale
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
  /** Take the height of the parent and give the code what the header leaves. */
  fill?: boolean
  /** Offer to copy the code; off where the code runs only where it stands. */
  copyable?: boolean
}

export function CodeSurface({
  code,
  locale,
  title,
  actions,
  children,
  fill,
  copyable = true,
}: CodeSurfaceProps) {
  const t = useWords(locale)
  const [status, copyText] = useCopy(locale)
  const copy = () => copyText(String(code), t('code.copied'))
  return (
    <section data-code-block className={fill ? 'flex h-full min-h-0 flex-col' : undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <span className="text-sm font-semibold">{title}</span>
        <div className="flex flex-wrap gap-2">
          {actions}
          {copyable && (
            <Button size="sm" onClick={copy}>
              {t('code.copy')}
            </Button>
          )}
        </div>
      </div>
      <div
        className={`mockup-code w-full ${fill ? 'flex min-h-0 flex-1 flex-col border border-base-300 focus-within:border-primary' : ''}`}
      >
        {children}
      </div>
      <span className="text-sm" role="status">
        {status}
      </span>
    </section>
  )
}
