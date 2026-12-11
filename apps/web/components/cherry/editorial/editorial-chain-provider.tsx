'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

import chainCatalog from '@/public/cryptopedia/chains.json'
import type { SelectedChain } from './editorial-brand'

interface EditorialChainContextValue {
  activeChain: SelectedChain
  setActiveChain: (chain: SelectedChain) => void
}

const EditorialChainContext = createContext<EditorialChainContextValue | null>(null)

/* 고른 체인은 이 브라우저에 기억한다 — 새로고침하거나 새 탭(블록체인 지식은 새 탭으로 열린다)에서도
   그 체인으로 이어지게. 예전엔 메모리에만 있어 Ethereum 을 골라도 새로 열면 Avalanche 로 돌아갔다 (12/12) */
export const ACTIVE_CHAIN_STORAGE_KEY = 'chainery-active-chain'

/** 기억한 체인 id 가 열 수 있는 체인이면 그 체인, 아니면 null */
export function storedChain(id: string | null | undefined): SelectedChain | null {
  const found = chainCatalog.items.find((chain) => chain.id === id)
  return found && found.status === 'AVAILABLE' ? found : null
}

export function EditorialChainProvider({ children }: { children: ReactNode }) {
  // 서버 렌더와 첫 화면은 기본 체인으로 그리고, 기억한 체인은 화면이 뜬 뒤 읽는다 (hydration 이 어긋나지 않게)
  const [activeChain, setChainState] = useState<SelectedChain>(
    chainCatalog.items.find((chain) => chain.id === chainCatalog.currentChainId) ?? chainCatalog.items[0]
  )

  useEffect(() => {
    let id: string | null = null
    try {
      id = window.localStorage.getItem(ACTIVE_CHAIN_STORAGE_KEY)
    } catch {
      return
    }
    const remembered = storedChain(id)
    if (remembered) setChainState((current) => (current.id === remembered.id ? current : remembered))
  }, [])

  const setActiveChain = useCallback((chain: SelectedChain) => {
    setChainState(chain)
    try {
      window.localStorage.setItem(ACTIVE_CHAIN_STORAGE_KEY, chain.id)
    } catch {
      // 저장소가 막혀 있으면 이번 탭에서만 유지한다
    }
  }, [])

  return (
    <EditorialChainContext.Provider value={{ activeChain, setActiveChain }}>
      {children}
    </EditorialChainContext.Provider>
  )
}

export function useEditorialChain() {
  const context = useContext(EditorialChainContext)
  if (!context) throw new Error('Editorial pages must be inside EditorialChainProvider')
  return context
}

/* 화면 문구에 넣을 지금 체인 이름 — 공급자 밖(단독 렌더 테스트)에서는 기본 컬렉션 Avalanche */
export function useActiveChainName(): string {
  return useContext(EditorialChainContext)?.activeChain.name ?? 'Avalanche'
}

/* 지금 체인 id — 공급자 밖에서는 기본 컬렉션 avalanche */
export function useActiveChainId(): string {
  return useContext(EditorialChainContext)?.activeChain.id ?? 'avalanche'
}
