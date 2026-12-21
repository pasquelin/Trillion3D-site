import assert from 'node:assert/strict'
import { test } from 'node:test'
import { unopenedMessage } from './capture.ts'

test("a capture whose opening never ended says why: the loading screen's line and the page's errors", () => {
  assert.equal(
    unopenedMessage('examples/a.html', ['GPU device lost', 'boom'], 'The device was lost (lost)'),
    'examples/a.html: its opening did not end on an image; ' +
      'the loading screen says "The device was lost (lost)"; the page raised: GPU device lost; boom',
  )
  assert.equal(
    unopenedMessage('examples/a.html', [], null),
    'examples/a.html: its opening did not end on an image; ' +
      'the loading screen says nothing; the page raised nothing',
  )
})
