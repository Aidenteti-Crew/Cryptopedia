import assert from 'node:assert/strict'
import test from 'node:test'

import { FEEDBACK_KINDS, kindOf, sendFeedback } from './beta-feedback'

test('feedback kinds match the API list (apps/api beta-feedback.dto.ts)', () => {
  assert.deepEqual(
    FEEDBACK_KINDS.map((kind) => kind.id),
    ['BUG', 'CONTENT', 'IDEA', 'OTHER']
  )
  assert.equal(kindOf('UNKNOWN').id, 'OTHER')
})

test('an empty or too long message is not sent', async () => {
  assert.equal(await sendFeedback({ kind: 'BUG', message: '   ', chainId: null }), 'invalid')
  assert.equal(await sendFeedback({ kind: 'BUG', message: 'x'.repeat(2001), chainId: null }), 'invalid')
})
