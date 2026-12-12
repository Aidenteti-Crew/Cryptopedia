import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GitProposalsAdapter, parseProposal } from '../src/adapters/git-proposals-adapter.js'
import { parseProposalHeader, stageOfProposal } from '../src/classify/protocol-stage.js'
import type { ProposalRepoLocation, SourceConfig } from '../src/config/source-config.js'

describe('stageOfProposal', () => {
  it('maps EIP / ERC statuses, with a Final Core EIP counted as activated', () => {
    expect(stageOfProposal('EIP', 'Draft', 'Core')).toBe('PROPOSED')
    expect(stageOfProposal('EIP', 'Last Call', 'Core')).toBe('PROPOSED')
    expect(stageOfProposal('EIP', 'Final', 'Core')).toBe('ACTIVATED')
    expect(stageOfProposal('EIP', 'Final', 'Interface')).toBe('ACCEPTED')
    expect(stageOfProposal('ERC', 'Final', 'ERC')).toBe('ACCEPTED')
    expect(stageOfProposal('ERC', 'Stagnant', 'ERC')).toBe('STALE')
    expect(stageOfProposal('EIP', 'Moved', 'Core')).toBeNull()
  })

  it('maps SIMD statuses', () => {
    expect(stageOfProposal('SIMD', 'Idea', 'Standard')).toBe('PROPOSED')
    expect(stageOfProposal('SIMD', 'Accepted', 'Standard')).toBe('ACCEPTED')
    expect(stageOfProposal('SIMD', 'Activated', 'Standard')).toBe('ACTIVATED')
    expect(stageOfProposal('SIMD', 'Withdrawn', 'Standard')).toBe('STALE')
  })
})

const eipLocation: ProposalRepoLocation = {
  repoUrl: 'https://github.com/ethereum/EIPs.git',
  branch: 'master',
  folder: 'EIPS',
  prefix: 'EIP',
  numberField: 'eip',
  categories: ['Core'],
  statuses: [],
  excludeStatuses: ['Withdrawn'],
  initialWindowDays: 30,
}

const eip = (number: number, status: string, category = 'Core', body = 'Spec text') => `---
eip: ${number}
title: Proposal ${number}
author: Alice (@alice) <alice@example.com>, Bob (@bob)
status: ${status}
type: Standards Track
category: ${category}
created: 2026-11-01
---

## Abstract

${body}
`

describe('parseProposal', () => {
  it('reads the frontmatter, drops mail addresses, and skips files that are not proposals', () => {
    expect(parseProposal(eip(7928, 'Draft'), eipLocation)).toMatchObject({
      label: 'EIP-7928',
      title: 'Proposal 7928',
      status: 'Draft',
      category: 'Core',
      authors: 'Alice (@alice), Bob (@bob)',
      created: '2026-11-01',
    })
    expect(parseProposal('# README\nno frontmatter', eipLocation)).toBeNull()
    const simd = `---\nsimd: '0326'\ntitle: Alpenglow\nauthors:\n  - Ann (Anza)\n  - Ben\nstatus: Review\ncategory: Standard\n---\nbody`
    expect(
      parseProposal(simd, { ...eipLocation, prefix: 'SIMD', numberField: 'simd', folder: 'proposals' })
    ).toMatchObject({ label: 'SIMD-0326', authors: 'Ann (Anza), Ben' })
  })
})

/* 실제 git 저장소를 임시 폴더에 만들어 "원격"으로 쓴다 — clone · fetch · log · diff 를 그대로 거친다 */
describe('GitProposalsAdapter', () => {
  let tmp: string
  let remote: string
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: remote,
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x' },
    }).toString()
  const write = (file: string, content: string) => {
    mkdirSync(path.join(remote, path.dirname(file)), { recursive: true })
    writeFileSync(path.join(remote, file), content)
  }
  const commit = (message: string) => {
    git('add', '-A')
    git('commit', '-q', '-m', message)
  }

  beforeAll(() => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'proposals-'))
    remote = path.join(tmp, 'remote')
    mkdirSync(remote)
    git('init', '-q', '-b', 'master')
    git('config', 'uploadpack.allowFilter', 'true')
    write('EIPS/eip-1.md', eip(1, 'Final', 'Meta'))
    write('EIPS/eip-7928.md', eip(7928, 'Draft'))
    write('EIPS/eip-7999.md', eip(7999, 'Withdrawn'))
    write('README.md', '# EIPs')
    commit('initial')
  })

  afterAll(() => {
    // 임시 폴더는 OS 가 정리한다
  })

  // the adapter only takes GitHub URLs, so a local runner rewrites the remote for clone
  const source = (cacheName: string) =>
    ({
      url: 'https://github.com/ethereum/EIPs',
      chain: 'ethereum',
      adapter: 'GIT_PROPOSALS',
      contentKind: 'GOVERNANCE',
      authority: 'OFFICIAL',
      proposals: eipLocation,
      sourceName: cacheName,
    }) as unknown as SourceConfig

  const runner = {
    run: async (args: string[], cwd?: string) => {
      const rewritten = args.map((a) => (a === eipLocation.repoUrl ? `file://${remote}` : a))
      return execFileSync('git', rewritten, { cwd }).toString()
    },
  }

  it('first run: the current state of kept proposals changed in the window, with a stage header', async () => {
    const adapter = new GitProposalsAdapter(runner, path.join(tmp, 'cache-a'))
    const result = await adapter.collect(source('a'), {})
    expect(result.status).toBe('SUCCESS')
    // Meta (category filter) and Withdrawn (excluded) are left out
    expect(result.articles.map((a) => a.title)).toEqual(['[CURRENT] EIP-7928: Proposal 7928'])
    const header = parseProposalHeader(result.articles[0]!.body)
    expect(header).toMatchObject({ label: 'EIP-7928', status: 'Draft', stage: 'PROPOSED', createdAt: '2026-11-01' })
    expect(result.articles[0]!.url).toMatch(/^https:\/\/github\.com\/ethereum\/EIPs\/blob\/[0-9a-f]{40}\/EIPS\/eip-7928\.md$/)
    expect(result.articles[0]!.author).toBe('Alice (@alice), Bob (@bob)')

    // nothing new → not modified
    expect((await adapter.collect(source('a'), result.cursor)).status).toBe('NOT_MODIFIED')

    // a typo fix is not an update; a status change and a new proposal are
    write('EIPS/eip-7928.md', eip(7928, 'Draft', 'Core', 'Spec text, typo fixed'))
    commit('typo')
    const typo = await adapter.collect(source('a'), result.cursor)
    expect(typo.articles).toEqual([])

    write('EIPS/eip-7928.md', eip(7928, 'Last Call'))
    write('EIPS/eip-8001.md', eip(8001, 'Draft'))
    commit('status change and new')
    const next = await adapter.collect(source('a'), typo.cursor)
    expect(next.articles.map((a) => a.title).sort()).toEqual([
      '[CREATED] EIP-8001: Proposal 8001',
      '[STATUS_CHANGED] EIP-7928: Proposal 7928',
    ])
    expect(parseProposalHeader(next.articles.find((a) => a.title.includes('7928'))!.body)?.status).toBe('Last Call')
  })
})
