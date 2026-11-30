import type {
  ScheduledMessage, KanbanCard, KanbanColumn, KanbanBoard, AppSettings, Template, SendLog, ActiveSend,
  Campaign, Task, SendEvent, SendSource, CrmLead, CrmJob, CrmDiag, AppliedPlan,
} from './types'
import { SCHEMA_VERSION } from './types'
import { DEFAULT_TEMPLATES } from './templates'

// ─── Default Data ──────────────────────────────────────────────────────────────

/** Funil padrão de pré-atendimento (nomes alinhados às etapas iniciais do funil UP - Comercial Geral no CRM). */
export const DEFAULT_COLUMNS: KanbanColumn[] = [
  { id: 'col-1', title: 'Novo lead', description: 'Entrou agora e ainda não recebeu contato.', color: '#7B896F', order: 0, createdAt: 0 },
  { id: 'col-2', title: 'Tentativa de contato', description: 'Primeira mensagem enviada; aguardando resposta.', color: '#56788A', order: 1, createdAt: 0 },
  { id: 'col-3', title: 'Em qualificação', description: 'Respondeu. Entendendo interesse, prazo e perfil.', color: '#4E8A86', order: 2, createdAt: 0 },
  { id: 'col-4', title: 'Diagnóstico', description: 'Renda, entrada e objetivo levantados; definindo o produto ideal.', color: '#8C6A8F', order: 3, createdAt: 0 },
  { id: 'col-5', title: 'Visita / Reunião agendada', description: 'Visita ou reunião marcada com o corretor.', color: '#B08A3E', order: 4, createdAt: 0 },
  { id: 'col-6', title: 'Follow-up qualificado', description: 'Qualificado, aguardando o momento certo. Retomar com follow-up.', color: '#3F6B4B', order: 5, createdAt: 0 },
  { id: 'col-7', title: 'Perdido', description: 'Sem interesse, sem resposta após a cadência ou fora do perfil.', color: '#A5432F', order: 6, createdAt: 0 },
]

export const DEFAULT_SETTINGS: AppSettings = {
  notifyBeforeMinutes: 5,
  autoLabels: true,
  batchSize: 40,
  batchPauseMinMin: 10,
  batchPauseMaxMin: 20,
  minIntervalSec: 60,
  maxConsecutiveFailures: 3,
  campaignMinFloorSec: 15,
  crmEnabled: false,
  crmDryRun: true,
  crmFirstType: '1 - Tentativa de contato',
  crmFollowupType: '4B - Follow-up realizado',
  crmAgent: 'pilot',
  aiProvider: 'claude',
  claudeModel: 'claude-haiku-5-5',
  geminiModel: 'gemini-flash-latest',
  geminiDailyLimit: 400,
  crmOwnerName: '',
  crmStageMap: {},
  crmSyncMaxPages: 80,
}

// ─── Storage Keys ──────────────────────────────────────────────────────────────

const KEYS = {
  SCHEDULED: 'wm_scheduled_messages',
  KANBAN_CARDS: 'wm_kanban_cards',
  KANBAN_COLUMNS: 'wm_kanban_columns',
  TEMPLATES: 'wm_templates',
  SETTINGS: 'wm_settings',
  SEND_LOG: 'wm_send_log',
  ACTIVE_SEND: 'wm_active_send',
  SCHEMA: 'wm_schema_version',
  CAMPAIGNS: 'wm_campaigns',
  TASKS: 'wm_tasks',
  HISTORY: 'wm_send_history',
  CRM_LEADS: 'wm_crm_leads',
  CRM_JOBS: 'wm_crm_jobs',
  CRM_DRIVER_TAB: 'wm_crm_driver_tab',
  CRM_DIAG: 'wm_crm_diag',
  GEMINI_KEY: 'wm_gemini_key',
  CLAUDE_KEY: 'wm_claude_key',
  GEMINI_USAGE: 'wm_gemini_usage',
  CRM_STAGES: 'wm_crm_stages',
  BOARDS: 'wm_boards',
  ACTIVE_BOARD: 'wm_active_board',
  APPLIED_PLANS: 'wm_applied_plans',
}

// ─── Generic helpers ───────────────────────────────────────────────────────────

async function get<T>(key: string, fallback: T): Promise<T> {
  const result = await chrome.storage.local.get(key)
  return result[key] !== undefined ? result[key] : fallback
}

async function set<T>(key: string, value: T): Promise<void> {
  await chrome.storage.local.set({ [key]: value })
}

// ─── Migração ──────────────────────────────────────────────────────────────────

/** Normaliza dados vindos do MVP (contactId) ou de backups antigos. */
export function migrateSchedules(list: ScheduledMessage[]): ScheduledMessage[] {
  return list.map(m => {
    const legacy = m as ScheduledMessage & { contactId?: string }
    const phone = legacy.phone ?? ''
    const withoutPhone = !phone && legacy.status === 'pending'
    return {
      ...m,
      phone,
      vars: m.vars ?? {},
      autoSend: m.autoSend ?? true,
      attempts: m.attempts ?? 0,
      status: withoutPhone ? 'failed' : m.status,
      failReason: withoutPhone ? 'Sem telefone (agendamento antigo). Reagende informando o número.' : m.failReason,
    }
  })
}

export function migrateCards(list: KanbanCard[]): KanbanCard[] {
  return list.map(c => {
    const created = c.createdAt ?? Date.now()
    return {
      ...c,
      phone: c.phone ?? '',
      tags: c.tags ?? [],
      notes: c.notes ?? '',
      columnChangedAt: c.columnChangedAt ?? c.updatedAt ?? created,
      columnHistory: c.columnHistory ?? [{ columnId: c.columnId, at: created }],
    }
  })
}

export async function ensureSchema(): Promise<void> {
  const version = await get<number>(KEYS.SCHEMA, 0)
  if (version >= SCHEMA_VERSION) return
  await set(KEYS.SCHEDULED, migrateSchedules(await get<ScheduledMessage[]>(KEYS.SCHEDULED, [])))
  await set(KEYS.KANBAN_CARDS, migrateCards(await get<KanbanCard[]>(KEYS.KANBAN_CARDS, [])))
  await set(KEYS.SCHEMA, SCHEMA_VERSION)
}

// ─── Scheduled Messages ────────────────────────────────────────────────────────

export async function getScheduledMessages(): Promise<ScheduledMessage[]> {
  return get<ScheduledMessage[]>(KEYS.SCHEDULED, [])
}

export async function saveAllScheduledMessages(list: ScheduledMessage[]): Promise<void> {
  await set(KEYS.SCHEDULED, list)
}

export async function getScheduledMessage(id: string): Promise<ScheduledMessage | undefined> {
  return (await getScheduledMessages()).find(m => m.id === id)
}

export async function saveScheduledMessage(msg: ScheduledMessage): Promise<void> {
  const all = await getScheduledMessages()
  const idx = all.findIndex(m => m.id === msg.id)
  if (idx >= 0) all[idx] = msg
  else all.push(msg)
  await set(KEYS.SCHEDULED, all)
}

export async function deleteScheduledMessage(id: string): Promise<void> {
  const all = await getScheduledMessages()
  await set(KEYS.SCHEDULED, all.filter(m => m.id !== id))
}

export async function patchScheduledMessage(
  id: string,
  patch: Partial<ScheduledMessage>
): Promise<ScheduledMessage | undefined> {
  const all = await getScheduledMessages()
  const idx = all.findIndex(m => m.id === id)
  if (idx < 0) return undefined
  all[idx] = { ...all[idx], ...patch, updatedAt: Date.now() }
  await set(KEYS.SCHEDULED, all)
  return all[idx]
}

// ─── Boards ────────────────────────────────────────────────────────────────────

/** Quadro padrão (retrocompatível com dados existentes). */
export const DEFAULT_BOARD_ID = 'default'

export const DEFAULT_BOARD: KanbanBoard = {
  id: DEFAULT_BOARD_ID,
  name: 'Meu funil',
  isCrm: true,
  createdAt: 0,
}

/** Chave de storage para cards/colunas de um quadro específico. */
function cardsKey(boardId: string): string {
  return boardId === DEFAULT_BOARD_ID ? KEYS.KANBAN_CARDS : `wm_cards_${boardId}`
}
function colsKey(boardId: string): string {
  return boardId === DEFAULT_BOARD_ID ? KEYS.KANBAN_COLUMNS : `wm_cols_${boardId}`
}

/** Chaves de um quadro, para quem precisa observar mudanças. */
export function boardStorageKeys(boardId: string): string[] {
  return [cardsKey(boardId), colsKey(boardId), KEYS.BOARDS]
}

export async function getBoards(): Promise<KanbanBoard[]> {
  return get<KanbanBoard[]>(KEYS.BOARDS, [DEFAULT_BOARD])
}

export async function saveBoards(boards: KanbanBoard[]): Promise<void> {
  await set(KEYS.BOARDS, boards)
}

export async function getActiveBoardId(): Promise<string> {
  return get<string>(KEYS.ACTIVE_BOARD, DEFAULT_BOARD_ID)
}

export async function setActiveBoardId(id: string): Promise<void> {
  await set(KEYS.ACTIVE_BOARD, id)
}

export async function deleteBoard(boardId: string): Promise<void> {
  if (boardId === DEFAULT_BOARD_ID) return
  const boards = (await getBoards()).filter(b => b.id !== boardId)
  await chrome.storage.local.remove([cardsKey(boardId), colsKey(boardId)])
  await saveBoards(boards)
}

// ─── Kanban Cards ──────────────────────────────────────────────────────────────

export async function getKanbanCards(boardId = DEFAULT_BOARD_ID): Promise<KanbanCard[]> {
  return get<KanbanCard[]>(cardsKey(boardId), [])
}

export async function saveKanbanCard(card: KanbanCard, boardId = DEFAULT_BOARD_ID): Promise<void> {
  const all = await getKanbanCards(boardId)
  const idx = all.findIndex(c => c.id === card.id)
  if (idx >= 0) all[idx] = card
  else all.push(card)
  await set(cardsKey(boardId), all)
}

export async function deleteKanbanCard(id: string, boardId = DEFAULT_BOARD_ID): Promise<void> {
  const all = await getKanbanCards(boardId)
  await set(cardsKey(boardId), all.filter(c => c.id !== id))
}

export async function saveAllKanbanCards(cards: KanbanCard[], boardId = DEFAULT_BOARD_ID): Promise<void> {
  await set(cardsKey(boardId), cards)
}

// ─── Kanban Columns ────────────────────────────────────────────────────────────

export async function getKanbanColumns(boardId = DEFAULT_BOARD_ID): Promise<KanbanColumn[]> {
  return get<KanbanColumn[]>(colsKey(boardId), DEFAULT_COLUMNS)
}

export async function saveKanbanColumns(columns: KanbanColumn[], boardId = DEFAULT_BOARD_ID): Promise<void> {
  await set(colsKey(boardId), columns)
}

// ─── Templates ─────────────────────────────────────────────────────────────────

export async function getTemplates(): Promise<Template[]> {
  return get<Template[]>(KEYS.TEMPLATES, DEFAULT_TEMPLATES)
}

export async function saveTemplates(templates: Template[]): Promise<void> {
  await set(KEYS.TEMPLATES, templates)
}

// ─── Settings ──────────────────────────────────────────────────────────────────

export async function getSettings(): Promise<AppSettings> {
  const stored = await get<Partial<AppSettings>>(KEYS.SETTINGS, {})
  return { ...DEFAULT_SETTINGS, ...stored }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await set(KEYS.SETTINGS, settings)
}

// ─── Send log (limite diário) ──────────────────────────────────────────────────

export function todayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

export async function getTodayLog(): Promise<SendLog> {
  const log = await get<SendLog | null>(KEYS.SEND_LOG, null)
  const today = todayKey()
  if (!log || log.date !== today) {
    return { date: today, count: 0, lastSentAt: log?.lastSentAt ?? 0 }
  }
  return log
}

export async function registerSend(): Promise<SendLog> {
  const log = await getTodayLog()
  const next: SendLog = { ...log, count: log.count + 1, lastSentAt: Date.now() }
  await set(KEYS.SEND_LOG, next)
  return next
}

// ─── Envio em andamento ────────────────────────────────────────────────────────

export async function getActiveSend(): Promise<ActiveSend | null> {
  return get<ActiveSend | null>(KEYS.ACTIVE_SEND, null)
}

export async function setActiveSend(job: ActiveSend | null): Promise<void> {
  if (job) await set(KEYS.ACTIVE_SEND, job)
  else await chrome.storage.local.remove(KEYS.ACTIVE_SEND)
}

// ─── Mudança de coluna (histórico para métricas) ───────────────────────────────

export function applyColumnChange(card: KanbanCard, columnId: string, now = Date.now()): KanbanCard {
  if (card.columnId === columnId) return card
  return {
    ...card,
    columnId,
    columnChangedAt: now,
    columnHistory: [...card.columnHistory, { columnId, at: now }].slice(-50),
    updatedAt: now,
  }
}

// ─── Campanhas ─────────────────────────────────────────────────────────────────

export async function getCampaigns(): Promise<Campaign[]> {
  return get<Campaign[]>(KEYS.CAMPAIGNS, [])
}

export async function saveAllCampaigns(list: Campaign[]): Promise<void> {
  await set(KEYS.CAMPAIGNS, list)
}

export async function getCampaign(id: string): Promise<Campaign | undefined> {
  return (await getCampaigns()).find(c => c.id === id)
}

export async function saveCampaign(campaign: Campaign): Promise<void> {
  const all = await getCampaigns()
  const idx = all.findIndex(c => c.id === campaign.id)
  const next = { ...campaign, updatedAt: Date.now() }
  if (idx >= 0) all[idx] = next
  else all.push(next)
  await set(KEYS.CAMPAIGNS, all)
}

export async function deleteCampaign(id: string): Promise<void> {
  await set(KEYS.CAMPAIGNS, (await getCampaigns()).filter(c => c.id !== id))
}

// ─── Tarefas ───────────────────────────────────────────────────────────────────

export async function getTasks(): Promise<Task[]> {
  return get<Task[]>(KEYS.TASKS, [])
}

export async function saveAllTasks(list: Task[]): Promise<void> {
  await set(KEYS.TASKS, list)
}

export async function saveTask(task: Task): Promise<void> {
  const all = await getTasks()
  const idx = all.findIndex(t => t.id === task.id)
  if (idx >= 0) all[idx] = task
  else all.push(task)
  await set(KEYS.TASKS, all)
}

export async function deleteTask(id: string): Promise<void> {
  await set(KEYS.TASKS, (await getTasks()).filter(t => t.id !== id))
}

// ─── Histórico de envios (métricas) ────────────────────────────────────────────

const HISTORY_CAP = 5000

export async function getSendHistory(): Promise<SendEvent[]> {
  return get<SendEvent[]>(KEYS.HISTORY, [])
}

export async function saveAllSendHistory(list: SendEvent[]): Promise<void> {
  await set(KEYS.HISTORY, list.slice(-HISTORY_CAP))
}

export async function appendSendEvent(phone: string, source: SendSource): Promise<void> {
  const all = await getSendHistory()
  all.push({ ts: Date.now(), phone, source })
  await set(KEYS.HISTORY, all.slice(-HISTORY_CAP))
}

// ─── CRM Incbook ───────────────────────────────────────────────────────────────

export async function getCrmLeads(): Promise<CrmLead[]> {
  return get<CrmLead[]>(KEYS.CRM_LEADS, [])
}

/** Mescla leads lidos do CRM (por id), mantendo os campos que a página atual não trouxe. */
export async function mergeCrmLeads(incoming: CrmLead[]): Promise<void> {
  if (incoming.length === 0) return
  const byId = new Map((await getCrmLeads()).map(l => [l.id, l]))
  for (const l of incoming) {
    const old = byId.get(l.id)
    byId.set(l.id, {
      ...old,
      ...l,
      phones: l.phones.length ? l.phones : old?.phones ?? [],
      empreendimentos: l.empreendimentos.length ? l.empreendimentos : old?.empreendimentos ?? [],
      stage: l.stage ?? old?.stage,
    })
  }
  const all = [...byId.values()].sort((a, b) => b.syncedAt - a.syncedAt).slice(0, 3000)
  await set(KEYS.CRM_LEADS, all)
}

export async function getCrmJobs(): Promise<CrmJob[]> {
  return get<CrmJob[]>(KEYS.CRM_JOBS, [])
}

export async function saveAllCrmJobs(list: CrmJob[]): Promise<void> {
  await set(KEYS.CRM_JOBS, list.slice(-500))
}

/**
 * Leitura-modificação-gravação dos jobs do CRM em fila: duas atualizações quase simultâneas
 * (ex.: o texto do passo e o id do lead) não podem se sobrescrever e perder dados.
 */
let crmJobsQueue: Promise<unknown> = Promise.resolve()
function serialCrmJobs<T>(fn: () => Promise<T>): Promise<T> {
  const run = crmJobsQueue.then(fn, fn)
  crmJobsQueue = run.catch(() => undefined)
  return run
}

export function saveCrmJob(job: CrmJob): Promise<void> {
  return serialCrmJobs(async () => {
    const all = await getCrmJobs()
    const idx = all.findIndex(j => j.id === job.id)
    const next = { ...job, updatedAt: Date.now() }
    if (idx >= 0) all[idx] = next
    else all.push(next)
    await saveAllCrmJobs(all)
  })
}

export function patchCrmJob(id: string, patch: Partial<CrmJob>): Promise<CrmJob | undefined> {
  return serialCrmJobs(async () => {
    const all = await getCrmJobs()
    const idx = all.findIndex(j => j.id === id)
    if (idx < 0) return undefined
    all[idx] = { ...all[idx], ...patch, updatedAt: Date.now() }
    await saveAllCrmJobs(all)
    return all[idx]
  })
}

/** Acrescenta uma linha ao rastro do job (últimas 60) e, opcionalmente, atualiza a mensagem exibida. */
export function appendCrmTrace(id: string, text: string, alsoMessage = false): Promise<void> {
  return serialCrmJobs(async () => {
    const all = await getCrmJobs()
    const idx = all.findIndex(j => j.id === id)
    if (idx < 0) return
    const trace = [...(all[idx].trace ?? []), { t: Date.now(), text }].slice(-60)
    all[idx] = { ...all[idx], trace, ...(alsoMessage ? { message: text } : {}), updatedAt: Date.now() }
    await saveAllCrmJobs(all)
  })
}

export async function getCrmDriverTab(): Promise<number | null> {
  return get<number | null>(KEYS.CRM_DRIVER_TAB, null)
}

export async function setCrmDriverTab(id: number | null): Promise<void> {
  if (id === null) await chrome.storage.local.remove(KEYS.CRM_DRIVER_TAB)
  else await set(KEYS.CRM_DRIVER_TAB, id)
}

export async function getCrmDiag(): Promise<CrmDiag | null> {
  return get<CrmDiag | null>(KEYS.CRM_DIAG, null)
}

export async function setCrmDiag(d: CrmDiag): Promise<void> {
  await set(KEYS.CRM_DIAG, d)
}

// ─── Gemini (chave fora das configurações e do backup) ─────────────────────────

/** Chave digitada pelo usuário em Configurações. Nunca entra no backup nem é lida pelas páginas do WhatsApp/CRM. */
export async function getGeminiUserKey(): Promise<string> {
  return get<string>(KEYS.GEMINI_KEY, '')
}

export async function setGeminiUserKey(key: string): Promise<void> {
  if (key.trim()) await set(KEYS.GEMINI_KEY, key.trim())
  else await chrome.storage.local.remove(KEYS.GEMINI_KEY)
}

/** Chave do Claude digitada em Configurações (fora do backup, como a do Gemini). */
export async function getClaudeUserKey(): Promise<string> {
  return get<string>(KEYS.CLAUDE_KEY, '')
}

export async function setClaudeUserKey(key: string): Promise<void> {
  if (key.trim()) await set(KEYS.CLAUDE_KEY, key.trim())
  else await chrome.storage.local.remove(KEYS.CLAUDE_KEY)
}

export interface GeminiUsage { date: string; count: number }

export async function getGeminiUsage(today: string): Promise<GeminiUsage> {
  const u = await get<GeminiUsage | null>(KEYS.GEMINI_USAGE, null)
  return u && u.date === today ? u : { date: today, count: 0 }
}

export async function bumpGeminiUsage(today: string): Promise<GeminiUsage> {
  const u = await getGeminiUsage(today)
  const next = { date: today, count: u.count + 1 }
  await set(KEYS.GEMINI_USAGE, next)
  return next
}

/** Etapas do CRM vistas na última sincronização (para o mapeamento em Configurações). */
export async function getCrmStages(): Promise<string[]> {
  return get<string[]>(KEYS.CRM_STAGES, [])
}

export async function setCrmStages(list: string[]): Promise<void> {
  await set(KEYS.CRM_STAGES, list)
}

// ─── Códigos do Claude já aplicados ───────────────────────────────────────────

export async function getAppliedPlans(): Promise<AppliedPlan[]> {
  return get<AppliedPlan[]>(KEYS.APPLIED_PLANS, [])
}

export async function addAppliedPlan(plan: AppliedPlan): Promise<void> {
  await set(KEYS.APPLIED_PLANS, [...await getAppliedPlans(), plan].slice(-100))
}

export const STORAGE_KEYS = KEYS
