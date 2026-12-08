import test from 'node:test'
import assert from 'node:assert/strict'
import { cloudCallsEnabled } from '../utils/cloudHealth.js'

test('CLI local mode does not call an injected cloud instance', () => {
    assert.equal(cloudCallsEnabled('true'), false)
    assert.equal(cloudCallsEnabled('false'), true)
    assert.equal(cloudCallsEnabled(undefined), true)
})
