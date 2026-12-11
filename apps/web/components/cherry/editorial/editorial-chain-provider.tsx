'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'

import chainCatalog from '@/public/cryptopedia/chains.json'
import type { SelectedChain } from './editorial-brand'

interface EditorialChainContextValue {
  activeChain: SelectedChain
  setActiveChain: (chain: SelectedChain) => void
}

const EditorialChainContext = createContext<EditorialChainContextValue | null>(null)

export function EditorialChainProvider({ children }: { children: ReactNode }) {
  const [activeChain, setActiveChain] = useState<SelectedChain>(
    chainCatalog.items.find((chain) => chain.id === chainCatalog.currentChainId) ?? chainCatalog.items[0]
  )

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
