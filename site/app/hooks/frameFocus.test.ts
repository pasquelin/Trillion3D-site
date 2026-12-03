import assert from 'node:assert/strict'
import test from 'node:test'
import { scrollsInside } from './frameFocus.ts'

/** A node of a wheel's path: an element with its box and its `overflow-y`, or anything else. */
interface Node {
  nodeType?: number
  scrollHeight?: number
  clientHeight?: number
  overflow?: string
}
const overflowY = (node: Node) => node.overflow ?? 'visible'
const element = (scrollHeight: number, clientHeight: number, overflow?: string): Node => ({
  nodeType: 1,
  scrollHeight,
  clientHeight,
  overflow,
})

/** A wheel over a row of the engine's details window, as the frame's window hears it: the row,
 * the window's body that scrolls, the kit's shadow root, its host over the whole page, the page. */
const row = element(20, 20)
const body = element(900, 300, 'auto')
const shadowRoot: Node = { nodeType: 11 }
const host = element(600, 600)
const page = [element(600, 600), element(600, 600), { nodeType: 9 }, {}]

test('a wheel over a panel that scrolls inside a shadow root is the panel’s', () => {
  assert.equal(scrollsInside([row, body, shadowRoot, host, ...page], overflowY), true)
})

test('the shadow host walked up alone, which is all an event’s target shows, scrolls nothing', () => {
  assert.equal(scrollsInside([host, ...page], overflowY), false)
})

test('a box scrolls only when it holds more than it shows and its overflow scrolls', () => {
  assert.equal(scrollsInside([element(900, 300, 'scroll'), ...page], overflowY), true)
  assert.equal(scrollsInside([element(900, 300, 'hidden'), ...page], overflowY), false)
  assert.equal(scrollsInside([element(900, 300), ...page], overflowY), false)
  assert.equal(scrollsInside([element(300, 300, 'auto'), ...page], overflowY), false)
})

test('what is no element on the path — a shadow root, the document, the window — is never read', () => {
  const read: Node[] = []
  const reading = (node: Node) => (read.push(node), 'auto')
  const tall: Node = { nodeType: 11, scrollHeight: 900, clientHeight: 300 }
  assert.equal(scrollsInside([tall, { scrollHeight: 900, clientHeight: 300 }], reading), false)
  assert.deepEqual(read, [])
})
