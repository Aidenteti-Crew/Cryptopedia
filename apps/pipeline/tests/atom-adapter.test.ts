import { describe, expect, it, vi } from 'vitest'

import { AtomAdapter } from '../src/adapters/atom-adapter.js'
import type { SourceConfig } from '../src/config/source-config.js'

const source: SourceConfig = {
  url: 'https://github.com/ava-labs/avalanchego/releases.atom',
  chain: 'avalanche',
  sourceName: 'AvalancheGo Releases',
  sourceType: 'RSS',
  adapter: 'ATOM',
  contentKind: 'RELEASE',
  authority: 'OFFICIAL',
  enabled: true,
  recencyWindowDays: 7,
  consecutiveFailuresThreshold: 3,
}

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>tag:github.com,2008:Repository/123/v1.2.3</id>
    <updated>2026-09-25T01:02:03Z</updated>
    <title>v1.2.3</title>
    <content type="html">Release notes</content>
    <author><name>ava-labs</name></author>
    <link rel="alternate" href="https://github.com/ava-labs/avalanchego/releases/tag/v1.2.3" />
  </entry>
</feed>`

describe('AtomAdapter', () => {
  it('parses entries and advances HTTP cursor metadata', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(feed, {
          headers: { etag: '"feed-v1"', 'last-modified': 'Fri, 25 Sep 2026 01:02:03 GMT' },
        })
    )
    const result = await new AtomAdapter(fetchFn).collect(source)

    expect(result.status).toBe('SUCCESS')
    expect(result.articles[0]).toMatchObject({
      guid: 'tag:github.com,2008:Repository/123/v1.2.3',
      title: 'v1.2.3',
      body: 'Release notes',
      author: 'ava-labs',
    })
    expect(result.cursor.etag).toBe('"feed-v1"')
  })

  it('uses conditional headers and treats 304 as a successful no-op', async () => {
    const fetchFn = vi.fn(async (_url: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      expect(headers.get('If-None-Match')).toBe('"feed-v1"')
      return new Response(null, { status: 304 })
    })

    const cursor = { value: 'release-1', etag: '"feed-v1"' }
    const result = await new AtomAdapter(fetchFn).collect(source, cursor)
    expect(result).toEqual({ status: 'NOT_MODIFIED', articles: [], cursor })
  })
})

describe('AtomAdapter reading an RSS 2.0 feed', () => {
  const rssSource: SourceConfig = {
    ...source,
    url: 'https://blog.ethereum.org/en/feed.xml',
    chain: 'ethereum',
    sourceName: 'Ethereum Foundation Blog',
    adapter: 'RSS',
    contentKind: 'BLOG',
  }
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Ethereum Foundation Blog</title>
    <item>
      <title><![CDATA[Protocol Update 001]]></title>
      <link>https://blog.ethereum.org/en/2026/12/09/protocol-update-001</link>
      <guid isPermaLink="true">https://blog.ethereum.org/en/2026/12/09/protocol-update-001</guid>
      <pubDate>Wed, 09 Dec 2026 00:00:00 GMT</pubDate>
      <dc:creator>EF</dc:creator>
      <description>short</description>
      <content:encoded><![CDATA[<p>Full post</p>]]></content:encoded>
    </item>
    <item>
      <title>Second</title>
      <link>https://blog.ethereum.org/en/2026/12/08/second</link>
      <pubDate>not a date</pubDate>
      <description>only a description</description>
    </item>
  </channel>
</rss>`

  it('maps items to articles: full content first, ISO dates, the link as guid when there is none', async () => {
    const result = await new AtomAdapter(async () => new Response(rss)).collect(rssSource)
    expect(result.articles).toHaveLength(2)
    expect(result.articles[0]).toMatchObject({
      title: 'Protocol Update 001',
      url: 'https://blog.ethereum.org/en/2026/12/09/protocol-update-001',
      guid: 'https://blog.ethereum.org/en/2026/12/09/protocol-update-001',
      body: '<p>Full post</p>',
      publishedAt: '2026-12-09T00:00:00.000Z',
      author: 'EF',
      adapter: 'RSS',
    })
    // an unreadable date is left empty so validation drops the item
    expect(result.articles[1]).toMatchObject({ guid: 'https://blog.ethereum.org/en/2026/12/08/second', body: 'only a description', publishedAt: '' })
  })
})
