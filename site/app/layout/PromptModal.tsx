import { useEffect, useState } from 'react'
import type { Locale } from '../../content/locale.ts'
import { loadPrompt } from '../examples/prompt.ts'
import { useWords } from '../i18n.ts'
import { Alert } from '../ui/Alert.tsx'
import { Button } from '../ui/Button.tsx'
import { Modal } from '../ui/Modal.tsx'
import { useCopy } from '../ui/CodeSurface.tsx'

interface PromptModalProps {
  /** The example whose prompt is shown. */
  example: string
  /** The example's title, in the modal's own. */
  title: string
  locale: Locale
  open: boolean
  onClose: () => void
}

/** The prompt that has an AI recreate an example: the words every prompt opens with — the engine,
 *  where to read it, how to load it — then the example's own, in the reader's language, to read
 *  and copy. */
export function PromptModal({ example, title, locale, open, onClose }: PromptModalProps) {
  const t = useWords(locale)
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="wide"
      title={`${t('demo.prompt')} · ${title}`}
      closeLabel={t('actions.close')}
    >
      <PromptText key={`${example}:${locale}`} example={example} locale={locale} />
    </Modal>
  )
}

/** The prompt itself, mounted while the modal is open, and again for another example or language:
 *  its prompt is read then, alone (`loadPrompt`): the page under the demo reads the same one. */
function PromptText({ example, locale }: { example: string; locale: Locale }) {
  const t = useWords(locale)
  // Undefined while the prompt is read; null when it could not be, or there is none for `example`.
  const [body, setBody] = useState<string | null>()
  const [status, copy] = useCopy(locale)
  useEffect(() => {
    let live = true
    loadPrompt(locale, example).then(
      (prompt) => live && setBody(prompt ?? null),
      () => live && setBody(null),
    )
    return () => {
      live = false
    }
  }, [example, locale])
  if (body === null)
    return (
      <Alert tone="error" role="alert">
        {t('demo.promptFailed')}
      </Alert>
    )
  const text = body === undefined ? undefined : `${t('demo.promptHeader')}\n\n${body}`
  return (
    <section className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm opacity-80">{t('demo.promptIntro')}</p>
        <Button
          size="sm"
          variant="primary"
          disabled={!text}
          onClick={() => text !== undefined && copy(text, t('demo.promptCopied'))}
        >
          {t('demo.promptCopy')}
        </Button>
      </div>
      <pre
        className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-box bg-base-200 p-4 font-sans text-sm leading-relaxed"
        tabIndex={0}
        aria-busy={!text}
      >
        {text ?? t('demo.promptLoading')}
      </pre>
      <span className="text-sm" role="status">
        {status}
      </span>
    </section>
  )
}
