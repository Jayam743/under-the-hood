import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchKeyPoint } from './rubric.ts'
import type { KeyPoint } from '../content/types.ts'

const kp = { id: 'k', text: 'DNS resolver caches records', synonyms: [] } as unknown as KeyPoint

test('keywords close together hit', () => {
  assert.equal(matchKeyPoint('the dns resolver caches records for later', kp).hit, true)
})

test('keywords scattered across a long answer do not hit', () => {
  const filler = Array(40).fill('lorem').join(' ')
  assert.equal(matchKeyPoint(`dns ${filler} resolver ${filler} caches ${filler} records`, kp).hit, false)
})

test('synonym phrases are exempt from proximity', () => {
  const withSyn = { ...kp, synonyms: ['name lookup'] } as KeyPoint
  assert.equal(matchKeyPoint('a name lookup happens', withSyn).hit, true)
})
