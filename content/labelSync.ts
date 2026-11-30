/**
 * Mantém as etiquetas do WhatsApp Business em dia, uma de cada vez e sem pressa.
 * Cada etiqueta é aplicada uma única vez: se o usuário tirar na mão, ela não volta.
 */

import {
  getBoards, getCampaigns, getKanbanCards, getKanbanColumns, getSettings, STORAGE_KEYS as K,
} from '../src/storage'
import { wantedLabels } from '../src/labels'
import { watchStorage } from '../src/storageWatch'
import { safeInterval } from '../src/alive'
import { wppCall, type WppResult } from '../src/wpp'

const DONE_KEY = 'wm_labels_done'
const GAP_MS = 2500
const RETRY_MS = 15 * 60_000     // contato sem conversa ainda: tenta de novo mais tarde
const BATCH = 80                 // por rodada

export interface LabelDeps {
  call: (args: { phone: string; label: string }) => Promise<WppResult<unknown>>
  wait: (ms: number) => Promise<void>
  now: () => number
}

const realDeps: LabelDeps = {
  call: args => wppCall('labelChat', args, 20_000),
  wait: ms => new Promise(r => setTimeout(r, ms)),
  now: () => Date.now(),
}

const retryAt = new Map<string, number>()
let unavailable = false
let running = false

async function getDone(): Promise<Record<string, number>> {
  return ((await chrome.storage.local.get(DONE_KEY))[DONE_KEY] as Record<string, number> | undefined) ?? {}
}

export async function syncLabels(deps: LabelDeps = realDeps): Promise<number> {
  if (running || unavailable || !(await getSettings()).autoLabels) return 0
  running = true
  let applied = 0
  try {
    const boards = await Promise.all((await getBoards()).map(async b => ({ columns: await getKanbanColumns(b.id), cards: await getKanbanCards(b.id) })))
    const done = await getDone()
    const pending = wantedLabels({ campaigns: await getCampaigns(), boards })
      .filter(w => !done[w.id] && (retryAt.get(w.id) ?? 0) <= deps.now())
      .slice(0, BATCH)
    for (const item of pending) {
      const r = await deps.call({ phone: item.phone, label: item.label })
      if (r.ok) {
        applied++
        await chrome.storage.local.set({ [DONE_KEY]: { ...await getDone(), [item.id]: deps.now() } })
      } else if (/no_chat/.test(r.error)) {
        retryAt.set(item.id, deps.now() + RETRY_MS)
        continue
      } else {
        // WhatsApp comum não tem etiquetas: não insiste até a página ser recarregada.
        if (/labels_unavailable/.test(r.error)) unavailable = true
        break
      }
      await deps.wait(GAP_MS)
    }
  } finally {
    running = false
  }
  return applied
}

export function startLabelSync() {
  const run = () => { void syncLabels().catch(() => undefined) }
  setTimeout(run, 20_000)   // dá tempo do WhatsApp carregar
  safeInterval(run, 60_000)
  watchStorage([K.CAMPAIGNS, K.KANBAN_CARDS, K.SETTINGS], run, 5000)
}
