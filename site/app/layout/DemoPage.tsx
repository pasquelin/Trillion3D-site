import { lazy, Suspense, useContext, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { exampleAddress, useWords } from '../i18n.ts'
import { Alert } from '../ui/Alert.tsx'
import { Button, LinkButton } from '../ui/Button.tsx'
import { CodeBlock } from '../ui/CodeBlock.tsx'
import { CodeSurface, writeClipboard } from '../ui/CodeSurface.tsx'
import { Fab } from '../ui/Fab.tsx'
import { Modal } from '../ui/Modal.tsx'
import { TabPanelState } from './PageTabs.tsx'
import { PromptModal } from './PromptModal.tsx'
import { RenderFrame } from '../ui/RenderFrame.tsx'
import { Toast, useToast } from '../ui/Toast.tsx'
import { usePortal } from './PortalContext.ts'
import { useDemo } from './useDemo.ts'
import { sandboxDocument, useSandbox } from './useSandbox.ts'

// The editor, and CodeMirror with it, loads with the sandbox alone.
const CodeInput = lazy(() => import('../ui/CodeInput.tsx').then((m) => ({ default: m.CodeInput })))

interface DemoPageProps {
  /** The standalone HTML file the demo runs, relative to the site root. */
  file: string
  title: string
  /** Makes the page the sandbox: the source is edited beside the render, under this picker of
   * the example it starts from. Without it, the source is read in a modal. */
  sandbox?: ReactNode
  /** In the modal of the source, the link that opens it in the sandbox. */
  sandboxHref?: string
  /** The example the demo is, when it is one: an action shows its prompt, the text that has an AI
   *  recreate it, when it has one (`prompted`), and another makes the project ZIP of its scene for
   *  the editor and downloads it. */
  example?: string
  /** Whether the example has a prompt: every one but the charts section's (`hasPrompt`). */
  prompted?: boolean
  /** Whether the page heads the demo with its own title (an example's tabs): the demo then fills
   *  the room it is given rather than the content area, and names no hidden heading. */
  titled?: boolean
}

/**
 * The page of a live demo: the demo fills the content area, and one floating button carries its
 * actions — its source (in a modal, to read; it imports what only the site serves, so it is
 * opened in the sandbox, never copied), the prompt that has an AI recreate it when it is an
 * example that has one, the link to share, its scene as an editor project when it is one, the
 * demo's own controls panel, fullscreen and restart. In the sandbox, the source is edited beside
 * the demo instead — left of it on wide screens, above it on narrow ones — and runs when asked.
 */
export function DemoPage({
  file,
  title,
  sandbox,
  sandboxHref,
  example,
  prompted,
  titled = false,
}: DemoPageProps) {
  const { locale } = usePortal().route
  const t = useWords(locale)
  // In a page's tab, the frame waits for the tab's first showing, and draws only while shown.
  const panel = useContext(TabPanelState)
  const demo = useDemo(file, panel.shown)
  const edits = useSandbox(file, demo.source)
  const [reading, setReading] = useState(false)
  const [prompting, setPrompting] = useState(false)
  const [toast, showToast] = useToast()
  const view = useRef<HTMLDivElement | null>(null)
  const share = () =>
    writeClipboard(location.href).then(
      () => showToast(t('demo.linkCopied')),
      () => showToast(t('demo.copyFailed')),
    )
  const editing = sandbox !== undefined
  // The project is cut and zipped in the page, by a chunk loaded on the first download.
  const download = (id: string) => {
    showToast(t('demo.projectPreparing'))
    import('../projects/editorProject.ts')
      .then(({ downloadEditorProject }) => downloadEditorProject(id, title, demo.frame.current))
      .then((left) => {
        if (left.length) console.info(`The editor project leaves out: ${left.join(', ')}`)
      })
      .catch((error: unknown) => {
        console.warn('The editor project could not be made:', error)
        showToast(t('demo.projectFailed'))
      })
  }
  // Run and Reset render again even an unchanged source: the frame restarts.
  const rerun = (change: () => void) => () => {
    change()
    demo.restart()
  }
  return (
    <>
      <section
        className={
          editing
            ? 'grid grid-cols-1 grid-rows-[repeat(2,min(70dvh,40rem))] gap-4 lg:h-full lg:grid-cols-2 lg:grid-rows-1'
            : 'grid h-full min-h-80 grid-cols-1 grid-rows-1'
        }
        data-demo={file}
      >
        {!titled && <h1 className="sr-only">{title}</h1>}
        {editing && (
          <CodeSurface
            fill
            code={edits.code}
            locale={locale}
            title={sandbox}
            actions={
              <>
                <Button size="sm" variant="primary" onClick={rerun(edits.run)}>
                  {t('code.run')}
                </Button>
                <Button size="sm" onClick={rerun(edits.reset)}>
                  {t('code.reset')}
                </Button>
              </>
            }
          >
            <Suspense>
              <CodeInput value={edits.code} onChange={edits.edit} label={t('code.editor')} />
            </Suspense>
          </CodeSurface>
        )}
        <RenderFrame
          fill
          ref={view}
          pending={demo.pending}
          loadingLabel={t('demo.loading')}
          keyboard={demo.failed ? undefined : { mode: 'load', hint: t('demo.keyboardHint') }}
        >
          {/* A failed read says so, and offers to try again; the sandbox runs nothing before the
            source has arrived. */}
          {demo.failed ? (
            <Alert tone="error" role="alert" className="absolute inset-x-4 top-4 z-20">
              <span>{t('demo.loadFailed')}</span>
              <Button size="sm" onClick={demo.retry}>
                {t('demo.retry')}
              </Button>
            </Alert>
          ) : (
            panel.opened &&
            (!editing || edits.shown) && (
              <iframe
                key={demo.run}
                ref={demo.frame}
                {...(editing
                  ? {
                      srcDoc: sandboxDocument(
                        edits.shown,
                        new URL(exampleAddress(file, locale), document.baseURI).href,
                      ),
                    }
                  : {
                      // Under the example's title and tabs, which say what a chart shows, its
                      // banner stays hidden (`examples/charts/chart.html`).
                      src: `${exampleAddress(file, locale)}${titled ? '&banner=0' : ''}`,
                    })}
                title={title}
                allow="fullscreen"
                onLoad={() => demo.loaded(demo.run)}
              />
            )
          )}
        </RenderFrame>
        <Fab
          label={t('demo.actions')}
          actions={[
            {
              id: 'code',
              icon: 'code' as const,
              label: t('demo.code'),
              onClick: () => setReading(true),
            },
            ...(example && prompted
              ? [
                  {
                    id: 'prompt',
                    icon: 'prompt' as const,
                    label: t('demo.prompt'),
                    onClick: () => setPrompting(true),
                  },
                ]
              : []),
            { id: 'share', icon: 'share' as const, label: t('demo.share'), onClick: share },
            ...(example
              ? [
                  {
                    id: 'download',
                    icon: 'download' as const,
                    label: t('demo.download'),
                    onClick: () => download(example),
                  },
                ]
              : []),
            {
              id: 'controls',
              icon: 'controls' as const,
              label: t('demo.controls'),
              pressed: demo.controls,
              onClick: demo.toggleControls,
            },
            {
              id: 'fullscreen',
              icon: 'fullscreen' as const,
              label: t('demo.fullscreen'),
              onClick: () => void view.current?.requestFullscreen().catch(() => {}),
            },
            {
              id: 'restart',
              icon: 'restart' as const,
              label: t('demo.restart'),
              onClick: demo.restart,
            },
            // The sandbox has no Code action: its source is on the page already.
          ].filter(({ id }) => !(editing && id === 'code'))}
        />
      </section>
      {/* The dialogs and the toast come after the demo, so the page's headings read in order. */}
      <Modal
        open={reading}
        onClose={() => setReading(false)}
        size="wide"
        title={file}
        closeLabel={t('actions.close')}
      >
        <CodeBlock
          code={demo.source}
          locale={locale}
          language="html"
          label={file}
          copyable={false}
          actions={
            sandboxHref && (
              <LinkButton size="sm" variant="primary" href={sandboxHref}>
                {t('sandbox.open')}
              </LinkButton>
            )
          }
        />
      </Modal>
      {example && prompted && (
        <PromptModal
          example={example}
          title={title}
          locale={locale}
          open={prompting}
          onClose={() => setPrompting(false)}
        />
      )}
      <Toast message={toast} />
    </>
  )
}
