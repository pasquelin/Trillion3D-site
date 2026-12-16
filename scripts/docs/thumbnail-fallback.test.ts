import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadReactComponents } from './render-react.ts'

const { showFallbackImage } = (await loadReactComponents('site/app/ui/Thumbnail.tsx')) as {
  showFallbackImage: typeof import('../../site/app/ui/Thumbnail.tsx').showFallbackImage
}

/** An image's attributes, as much of one as the fallback reads and writes. */
function image(attributes: Record<string, string>) {
  return {
    getAttribute: (name: string) => attributes[name] ?? null,
    removeAttribute: (name: string) => void delete attributes[name],
    get src() {
      return attributes.src
    },
    set src(value: string) {
      attributes.src = value
    },
    attributes,
  }
}

test('a capture that does not show gives way to its PNG, then to the placeholder, its widths with it', () => {
  const picture = image({
    src: './assets/examples/thumbnails/a.webp',
    srcset:
      './assets/examples/thumbnails/a-400.webp 400w, ./assets/examples/thumbnails/a.webp 800w',
    sizes: '50vw',
  })
  // A browser without WebP gets the capture in PNG first, the placeholder after.
  showFallbackImage(picture, './placeholder.svg')
  assert.deepEqual(picture.attributes, { src: './assets/examples/thumbnails/a.png' })
  showFallbackImage(picture, './placeholder.svg')
  assert.deepEqual(picture.attributes, { src: './placeholder.svg' })
  // The placeholder failing too is left alone, never retried.
  showFallbackImage(picture, './placeholder.svg')
  assert.deepEqual(picture.attributes, { src: './placeholder.svg' })
})
