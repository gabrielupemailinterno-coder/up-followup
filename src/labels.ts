/**
 * Quais etiquetas do WhatsApp Business cada contato deve ter, a partir do que a extensão sabe:
 * campanhas enviadas, quem pediu para não receber e quem está em etapa de pedido. Função pura.
 */

import type { Campaign, KanbanCard, KanbanColumn } from './types'
import { phoneKey } from './groupImport'
import { BLOCK_TAG, blockedKeys } from './optOut'

export const ORDER_LABEL = 'Fez pedido'
const ORDER_STAGE = /^(pedido feito|em produ[cç][aã]o|pronto para entrega|entregue|recompra)/i
const MAX_NAME = 25

export interface WantedLabel {
  id: string          // chave única: telefone + etiqueta
  phone: string
  label: string
}

/** "01 OCRE" vira "OCRE 1"; "04 OCRE - Kit Natal" vira "OCRE 4 Kit Natal". Outros nomes ficam iguais. */
export function labelForCampaign(name: string): string {
  const clean = name.normalize('NFC').replace(/\s+/g, ' ').trim()
  const m = clean.match(/^0*(\d+) ([^\s-]+)(?: ?- ?(.+))?$/)
  const label = m ? [m[2], m[1], m[3]].filter(Boolean).join(' ') : clean
  return label.slice(0, MAX_NAME).trim()
}

/** Campanhas de teste não geram etiqueta. */
export const isTestCampaign = (name: string) => /^teste\b/i.test(name.trim())

export interface LabelSource {
  campaigns: Campaign[]
  boards: { columns: KanbanColumn[]; cards: KanbanCard[] }[]
}

export function wantedLabels({ campaigns, boards }: LabelSource): WantedLabel[] {
  const out = new Map<string, WantedLabel>()
  const add = (phone: string, label: string) => {
    if (!phone || !label) return
    const id = `${phoneKey(phone)}|${label.toLowerCase()}`
    if (!out.has(id)) out.set(id, { id, phone, label })
  }

  for (const c of campaigns) {
    if (isTestCampaign(c.name)) continue
    for (const item of c.items) if (item.status === 'sent') add(item.phone, labelForCampaign(c.name))
  }

  // Quem pediu para sair vale para o telefone, em qualquer quadro.
  const blocked = new Set<string>()
  for (const b of boards) blockedKeys(b.columns, b.cards, blocked)
  for (const b of boards) {
    const order = new Set(b.columns.filter(c => ORDER_STAGE.test(c.title.normalize('NFC').trim())).map(c => c.id))
    for (const card of b.cards) {
      if (!card.phone) continue
      if (blocked.has(phoneKey(card.phone))) add(card.phone, BLOCK_TAG)
      if (order.has(card.columnId)) add(card.phone, ORDER_LABEL)
    }
  }
  return [...out.values()]
}
