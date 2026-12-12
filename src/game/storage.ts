import { detectiveRank, puzzleStats, totals } from './score'
import { initialState, type GameState } from './state'
import type { Scenario } from './types'

/** 読み書きに使う localStorage 互換の入れ物。テストでは差し替える */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * 従来のキーと保存形式のまま読み書きするシナリオ。
 * 既存プレイヤーの進行を移行の処理なしで引き継ぎ、公開を戻したときの旧版からも読めるようにする
 */
export const LEGACY_SCENARIO_ID = 'clocktower'
const LEGACY_KEY = 'clocktower-mystery:v1'
/** 最後に選んだシナリオの ID を置くキー */
export const CURRENT_KEY = 'clocktower-mystery:current'

/** シナリオの進行を保存するキー */
export function saveKey(scenarioId: string): string {
  return scenarioId === LEGACY_SCENARIO_ID ? LEGACY_KEY : `clocktower-mystery:${scenarioId}:v1`
}

function defaultStore(): KeyValueStore | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    // ストレージへのアクセス自体が禁止されている環境
    return null
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** 配列から、文字列かつ許可された ID だけを（重複なく）残す */
function keepIds(value: unknown, allowed: Set<string>, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback
  return [...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.has(v)))]
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0

/** ID ごとの回数から、許可された ID と 0 以上の整数だけを残す */
function keepCounts(value: unknown, allowed: Set<string>): Record<string, number> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).filter(([k, v]) => allowed.has(k) && isCount(v)),
  ) as Record<string, number>
}

/**
 * 保存データを読み込む。
 * 古い版で保存した項目の欠けたデータは初期値で補い、
 * シナリオに存在しない部屋・謎・証拠の ID は取り除く（部屋が無ければ開始の部屋へ戻す）
 */
export function parseSave(raw: string | null, scenario: Scenario): GameState {
  return readSave(raw, scenario) ?? initialState(scenario)
}

/** parseSave と同じ読み込み。保存データが無いか壊れていれば null を返す */
function readSave(raw: string | null, scenario: Scenario): GameState | null {
  if (!raw) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRecord(data)) return null

  const initial = initialState(scenario)
  const merged = { ...initial, ...data } as GameState
  const roomIds = new Set(Object.keys(scenario.rooms))
  const puzzleIds = new Set(Object.keys(scenario.puzzles))
  const evidenceIds = new Set(Object.keys(scenario.evidence))

  const room =
    typeof merged.room === 'string' && roomIds.has(merged.room) ? merged.room : scenario.startRoom
  const visited = keepIds(merged.visited, roomIds, initial.visited)
  if (!visited.includes(room)) visited.push(room)
  const solved = keepIds(merged.solved, puzzleIds, initial.solved)

  return {
    ...merged,
    started: merged.started === true,
    room,
    visited,
    solved,
    evidence: keepIds(merged.evidence, evidenceIds, initial.evidence),
    hintsUsed: keepCounts(merged.hintsUsed, puzzleIds),
    mistakes: keepCounts(merged.mistakes, puzzleIds),
    // この項目が無い古い保存データは、解いた謎だけを開いたことにする
    seen: [...new Set([...keepIds(merged.seen, puzzleIds, []), ...solved])],
    // 最後の謎が解けていない保存データを「解決済み」として扱わない
    cleared: merged.cleared === true && solved.includes(scenario.finalPuzzle),
    // この項目が無い古い保存データは、一度も「はじめから」をしていないものとして扱う
    generation: isCount(merged.generation) ? merged.generation : initial.generation,
  }
}

/** 保存済みの並びを保ち、手元にしか無い ID を末尾に足す */
function unionIds(saved: string[], own: string[]): string[] {
  return [...new Set([...saved, ...own])]
}

/** ID ごとの回数を、大きいほうに合わせる */
function maxCounts(
  saved: Partial<Record<string, number>>,
  own: Partial<Record<string, number>>,
): Partial<Record<string, number>> {
  const out = { ...saved }
  for (const [id, n] of Object.entries(own)) {
    if (n !== undefined) out[id] = Math.max(out[id] ?? 0, n)
  }
  return out
}

/**
 * 保存する内容を決める。null なら書かない。
 * 同じ事件を開いた別のタブが先に保存していても、その進行を消さないようにする。
 * 世代が同じなら、増えるだけの記録を合わせる（回数は大きいほう、今いる部屋は手元のもの）。
 * ただし保存済みで解けている謎の回数は増やさない（解いた後の入力は成績に含めない）。
 * 世代が違えば新しいほうを残し、「はじめから」の前の進行を初期化の後へ持ち込まない
 */
function progressToSave(state: GameState, saved: GameState | null): GameState | null {
  if (saved === null || state.generation > saved.generation) return state
  if (state.generation < saved.generation) return null
  const unsolved = (counts: GameState['hintsUsed']) =>
    Object.fromEntries(Object.entries(counts).filter(([id]) => !saved.solved.includes(id)))
  return {
    ...state,
    started: saved.started || state.started,
    visited: unionIds(saved.visited, state.visited),
    solved: unionIds(saved.solved, state.solved),
    evidence: unionIds(saved.evidence, state.evidence),
    seen: unionIds(saved.seen, state.seen),
    hintsUsed: maxCounts(saved.hintsUsed, unsolved(state.hintsUsed)),
    mistakes: maxCounts(saved.mistakes, unsolved(state.mistakes)),
    cleared: saved.cleared || state.cleared,
  }
}

export function loadState(
  scenario: Scenario,
  store: KeyValueStore | null = defaultStore(),
): GameState {
  try {
    return parseSave(store?.getItem(saveKey(scenario.id)) ?? null, scenario)
  } catch {
    return initialState(scenario)
  }
}

export function saveState(
  scenario: Scenario,
  state: GameState,
  store: KeyValueStore | null = defaultStore(),
): void {
  try {
    if (!store) return
    const key = saveKey(scenario.id)
    const next = progressToSave(state, readSave(store.getItem(key), scenario))
    if (next) store.setItem(key, JSON.stringify(next))
  } catch {
    // プライベートブラウズ等で保存できなくても遊べるようにする
  }
}

/**
 * 「はじめから」で使う世代。
 * 保存済みと手元の大きいほうより 1 つ大きくし、別のタブが先に初期化していても、この初期化を最新にする
 */
export function nextGeneration(
  scenario: Scenario,
  state: GameState,
  store: KeyValueStore | null = defaultStore(),
): number {
  return Math.max(loadState(scenario, store).generation, state.generation) + 1
}

/** 最後に選んだシナリオの ID。登録されていない ID（公開を戻した後など）は無いものとして扱う */
export function loadCurrent(
  scenarios: Scenario[],
  store: KeyValueStore | null = defaultStore(),
): string | null {
  try {
    const id = store?.getItem(CURRENT_KEY) ?? null
    return id !== null && scenarios.some((s) => s.id === id) ? id : null
  } catch {
    return null
  }
}

export function saveCurrent(
  scenarioId: string,
  store: KeyValueStore | null = defaultStore(),
): void {
  try {
    store?.setItem(CURRENT_KEY, scenarioId)
  } catch {
    // 保存できなくても遊べる
  }
}

/** 一覧のカードに出す、シナリオの進行状況 */
export type ScenarioStatus =
  | { kind: 'new' }
  | { kind: 'playing'; solved: number; total: number }
  | { kind: 'cleared'; rank: string }

export function scenarioStatus(scenario: Scenario, state: GameState): ScenarioStatus {
  if (state.cleared) {
    const sum = totals(puzzleStats(scenario, state))
    return { kind: 'cleared', rank: detectiveRank(scenario, sum).title }
  }
  // タイトル画面の「つづきから」を出す条件と同じ
  if (hasProgress(state)) {
    return { kind: 'playing', solved: state.solved.length, total: scenario.puzzleOrder.length }
  }
  return { kind: 'new' }
}

export function hasProgress(state: GameState): boolean {
  return state.solved.length > 0 || state.visited.length > 1
}
