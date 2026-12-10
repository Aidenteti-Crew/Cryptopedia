import assert from 'node:assert/strict'
import test from 'node:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { EditorialCalendar } from './editorial-calendar'

const props = {
  month: '2026-10',
  selectedDay: '2026-10-15',
  onMonthChange: () => undefined,
  onSelectDay: () => undefined,
}

test('occupied days expose their count and item titles while empty dates have no item marker', () => {
  const html = renderToStaticMarkup(
    <EditorialCalendar
      {...props}
      items={[
        { id: 'a', title: 'Avalanche meetup', day: '2026-10-17' },
        { id: 'b', title: 'Builder workshop', day: '2026-10-17' },
      ]}
    />
  )
  assert.match(html, /aria-label="10월 17일, 2건, Avalanche meetup, Builder workshop"/)
  assert.match(html, />2건<\/span>/)
  assert.match(html, />Avalanche meetup<\/span>/)
  const emptyDay = html.match(
    /<button[^>]*aria-label="10월 16일, 0건"[^>]*>[\s\S]*?<\/button>/
  )?.[0]
  assert.ok(emptyDay)
  assert.doesNotMatch(emptyDay, /data-calendar-marker|건<\/span>/)
})

test('multi-day events mark every included day across a month boundary', () => {
  const html = renderToStaticMarkup(
    <EditorialCalendar
      {...props}
      items={[{ id: 'a', title: 'Conference', day: '2026-09-30', endDay: '2026-10-02' }]}
    />
  )
  assert.match(html, /aria-label="10월 1일, 1건, Conference"/)
  assert.match(html, /aria-label="10월 2일, 1건, Conference"/)
  assert.match(html, /aria-label="10월 3일, 0건"/)
})

test('a day whose events are all over is marked past and faded; one still ahead is drawn first', () => {
  const html = renderToStaticMarkup(
    <EditorialCalendar
      {...props}
      items={[
        { id: 'old', title: 'Old meetup', day: '2026-10-06', past: true },
        { id: 'gone', title: 'Gone workshop', day: '2026-10-07', past: true },
        { id: 'next', title: 'Next meetup', day: '2026-10-07' },
      ]}
    />
  )
  const cell = (label: string) =>
    html.match(new RegExp(`<button[^>]*aria-label="${label}[^"]*"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? ''
  const pastDay = cell('10월 6일, 1건, 지난 행사')
  assert.match(pastDay, /data-past="true"/)
  assert.match(pastDay, /opacity-45/)
  const mixedDay = cell('10월 7일, 2건, Next meetup, Gone workshop')
  assert.ok(mixedDay)
  assert.doesNotMatch(mixedDay, /data-past|opacity-45/)
  assert.match(mixedDay, />Next meetup<\/span>/)
})
