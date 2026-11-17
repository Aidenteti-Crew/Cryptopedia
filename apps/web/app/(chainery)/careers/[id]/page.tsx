import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { CareerDetailPage } from '@/components/cherry/editorial/career-detail-page'
import { isVerifiedJob } from '@/lib/careers-manual'
import { loadCareerDetail, loadCareers } from '@/lib/careers-store'

/* 채용 공고 상세 — 목록의 공고마다 한 장.
   한국어 정리는 수집 공고면 careers-detail.json (scripts/translate-careers.ts), 직접 올린 공고면 어드민에서 쓴 것 */

export const dynamicParams = false

export function generateStaticParams() {
  return loadCareers().data.items.map((job) => ({ id: job.id }))
}

type Props = { params: Promise<{ id: string }> }

const findJob = (id: string) => loadCareers().data.items.find((job) => job.id === id)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const job = findJob(id)
  if (!job) return {}
  return {
    title: `${job.title} · ${job.company}`,
    description: loadCareerDetail(id)?.summary ?? job.summaryKo ?? job.summary,
  }
}

export default async function Page({ params }: Props) {
  const { id } = await params
  const job = findJob(id)
  if (!job) notFound()
  return (
    <CareerDetailPage job={job} detail={loadCareerDetail(id)} verified={isVerifiedJob(job)} />
  )
}
