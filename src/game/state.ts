import { isUnlocked } from './scenario'
import type { EvidenceId, PuzzleId, RoomId, Scenario } from './types'

export interface GameState {
  started: boolean
  room: RoomId
  visited: RoomId[]
  solved: PuzzleId[]
  evidence: EvidenceId[]
  /** 謎ごとに開いたヒントの数 */
  hintsUsed: Partial<Record<PuzzleId, number>>
  /** 謎ごとに答えを間違えた回数 */
  mistakes: Partial<Record<PuzzleId, number>>
  /** 一度でも謎の画面を開いた謎（目印を伏せるシナリオで、題名を見せてよいか決める） */
  seen: PuzzleId[]
  cleared: boolean
  /**
   * 「はじめから」で初期化するたびに大きくなる番号。
   * 別のタブが保存した進行と合わせるとき、初期化より前の進行かどうかを見分ける
   */
  generation: number
}

export function initialState(scenario: Scenario): GameState {
  return {
    started: false,
    room: scenario.startRoom,
    visited: [scenario.startRoom],
    solved: [],
    evidence: [...scenario.initialEvidence],
    hintsUsed: {},
    mistakes: {},
    seen: [],
    cleared: false,
    generation: 0,
  }
}

export type Action =
  | { type: 'start' }
  | { type: 'move'; to: RoomId }
  | { type: 'open'; id: PuzzleId }
  | { type: 'solve'; id: PuzzleId }
  | { type: 'collect'; id: EvidenceId }
  | { type: 'hint'; id: PuzzleId }
  | { type: 'mistake'; id: PuzzleId }
  /** generation は、保存済みの進行も踏まえて決めた新しい世代（storage の nextGeneration） */
  | { type: 'reset'; generation: number }

function addUnique<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list : [...list, item]
}

/** シナリオごとの進行ロジック（謎の解放条件・報酬・最後の謎）を持った reducer を作る */
export function reducerFor(scenario: Scenario) {
  return function reducer(state: GameState, action: Action): GameState {
    switch (action.type) {
      case 'start':
        return { ...state, started: true }
      case 'move':
        return {
          ...state,
          room: action.to,
          visited: addUnique(state.visited, action.to),
        }
      case 'open':
        return { ...state, seen: addUnique(state.seen, action.id) }
      case 'solve': {
        // 手がかりがそろっていない謎は解けない（画面側でも入力させない）
        if (!isUnlocked(scenario, action.id, state.solved)) return state
        const reward = scenario.puzzles[action.id].reward
        return {
          ...state,
          solved: addUnique(state.solved, action.id),
          seen: addUnique(state.seen, action.id),
          evidence: reward ? addUnique(state.evidence, reward) : state.evidence,
          cleared: state.cleared || action.id === scenario.finalPuzzle,
        }
      }
      case 'collect':
        return { ...state, evidence: addUnique(state.evidence, action.id) }
      case 'hint': {
        const used = state.hintsUsed[action.id] ?? 0
        if (used >= scenario.puzzles[action.id].hints.length) return state
        return { ...state, hintsUsed: { ...state.hintsUsed, [action.id]: used + 1 } }
      }
      case 'mistake':
        // 解いた後の入力は成績に含めない
        if (state.solved.includes(action.id)) return state
        return {
          ...state,
          mistakes: { ...state.mistakes, [action.id]: (state.mistakes[action.id] ?? 0) + 1 },
        }
      case 'reset':
        return { ...initialState(scenario), started: true, generation: action.generation }
    }
  }
}
