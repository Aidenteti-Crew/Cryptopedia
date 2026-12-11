import assert from 'node:assert/strict'
import test from 'node:test'

import { contentGroupOf } from './analytics-content-group'

test('each menu area gets its own content group', () => {
  assert.equal(contentGroupOf('/'), '홈')
  assert.equal(contentGroupOf('/careers'), '채용')
  assert.equal(contentGroupOf('/careers/some-job'), '채용')
  assert.equal(contentGroupOf('/events'), '행사·이벤트')
  assert.equal(contentGroupOf('/knowledge/events/archive'), '행사·이벤트')
  assert.equal(contentGroupOf('/knowledge'), '블록체인 지식')
  assert.equal(contentGroupOf('/macro'), '블록체인 지식')
  assert.equal(contentGroupOf('/concepts/abc'), '블록체인 지식')
  assert.equal(contentGroupOf('/my-path'), '내 정보·로그인')
  assert.equal(contentGroupOf('/admin/careers'), '기타')
})

test('a path that only starts like a group name is not put in it', () => {
  assert.equal(contentGroupOf('/careers-guide'), '블록체인 지식')
  assert.equal(contentGroupOf('/eventsfoo'), '블록체인 지식')
})
