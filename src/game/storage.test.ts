import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ScenarioSelect } from '../components/ScenarioSelect'
import { reducerFor, initialState, type Action, type GameState } from './state'
import { SCENARIOS } from './scenarios'
import { clocktower } from './scenarios/clocktower'
import {
  CURRENT_KEY,
  loadCurrent,
  loadState,
  nextGeneration,
  parseSave,
  saveCurrent,
  saveKey,
  saveState,
  scenarioStatus,
  type KeyValueStore,
} from './storage'
import type { Scenario } from './types'

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>
} {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

/**
 * 選択の動作を確かめるためのダミーのシナリオ。本番のデータ（SCENARIOS）には含めない。
 * 部屋・謎・証拠はシナリオ 1 の ID の一部だけを持つ（ID を取り除く処理の検証にも使う）
 */
const dummy: Scenario = {
  ...clocktower,
  id: 'dummy',
  title: 'ダミーの事件',
  difficulty: 3,
  startRoom: 'study',
}

describe('保存のキー', () => {
  it('シナリオ 1 は従来のキー、それ以外は <ID>:v1 を使う', () => {
    expect(saveKey('clocktower')).toBe('clocktower-mystery:v1')
    expect(saveKey('observatory')).toBe('clocktower-mystery:observatory:v1')
    expect(saveKey('dummy')).toBe('clocktower-mystery:dummy:v1')
    expect(CURRENT_KEY).toBe('clocktower-mystery:current')
    // 本番に登録したシナリオの ID が、キーの形を壊す文字を含まない
    for (const s of SCENARIOS) expect(s.id).toMatch(/^[a-z][a-z0-9-]*$/)
  })
})

describe('更新前に保存した進行（シナリオ 1）', () => {
  // 更新前の版が書いた形式のまま。解いた謎・ヒント・誤答・部屋を持つ
  const legacy = {
    started: true,
    room: 'study',
    visited: ['hall', 'study'],
    solved: ['p1', 'p2'],
    evidence: ['case'],
    hintsUsed: { p1: 1, p3: 2 },
    mistakes: { p2: 3 },
    cleared: false,
  }

  it('従来のキーから、内容を変えずに続きから遊べる状態として読み込める', () => {
    const store = memoryStore({ 'clocktower-mystery:v1': JSON.stringify(legacy) })
    const s = loadState(clocktower, store)
    // seen の無い保存データは解いた謎を開いたものとし、generation の無い保存データは世代 0 とする
    expect(s).toEqual({ ...legacy, seen: ['p1', 'p2'], generation: 0 })
    expect(scenarioStatus(clocktower, s)).toEqual({ kind: 'playing', solved: 2, total: 10 })
  })

  it('保存すると従来のキーに同じ形式で書き、他のキーは増やさない', () => {
    const store = memoryStore()
    const state = { ...legacy, seen: ['p1', 'p2'], generation: 0 }
    saveState(clocktower, state, store)
    expect([...store.data.keys()]).toEqual(['clocktower-mystery:v1'])
    expect(JSON.parse(store.data.get('clocktower-mystery:v1')!)).toEqual(state)
  })

  it('読み込んで保存し直しても、既存のセーブデータが壊れない', () => {
    const raw = JSON.stringify(legacy)
    const store = memoryStore({ 'clocktower-mystery:v1': raw })
    saveState(clocktower, loadState(clocktower, store), store)
    expect(JSON.parse(store.data.get('clocktower-mystery:v1')!)).toEqual({
      ...legacy,
      seen: ['p1', 'p2'],
      generation: 0,
    })
  })

  it('開いた謎の記録は保存され、存在しない ID は取り除かれる', () => {
    const raw = JSON.stringify({ ...legacy, seen: ['p3', 'nope', 7] })
    expect(parseSave(raw, clocktower).seen).toEqual(['p3', 'p1', 'p2'])
  })

  it('解決済みの保存データは「解決済み」になり、ランクが出る', () => {
    const cleared = { ...legacy, solved: clocktower.puzzleOrder, cleared: true }
    const s = parseSave(JSON.stringify(cleared), clocktower)
    expect(s.cleared).toBe(true)
    expect(scenarioStatus(clocktower, s).kind).toBe('cleared')
  })
})

describe('シナリオごとの保存', () => {
  it('シナリオ 1 以外の進行は別のキーに保存され、互いに影響しない', () => {
    const store = memoryStore()
    const a = reducerFor(clocktower)(initialState(clocktower), { type: 'solve', id: 'p1' })
    const b = reducerFor(dummy)(initialState(dummy), { type: 'solve', id: 'p4' })
    saveState(clocktower, a, store)
    saveState(dummy, b, store)
    expect([...store.data.keys()].sort()).toEqual([
      'clocktower-mystery:dummy:v1',
      'clocktower-mystery:v1',
    ])
    expect(loadState(clocktower, store).solved).toEqual(['p1'])
    expect(loadState(dummy, store).solved).toEqual(['p4'])
  })

  it('「はじめから」は選んだシナリオの進行だけを書き換える', () => {
    const store = memoryStore()
    saveState(clocktower, { ...initialState(clocktower), solved: ['p1'], started: true }, store)
    saveState(dummy, { ...initialState(dummy), solved: ['p4'], started: true }, store)
    const loaded = loadState(dummy, store)
    const reset = reducerFor(dummy)(loaded, {
      type: 'reset',
      generation: nextGeneration(dummy, loaded, store),
    })
    saveState(dummy, reset, store)
    expect(loadState(dummy, store).solved).toEqual([])
    expect(loadState(clocktower, store).solved).toEqual(['p1'])
  })

  it('最後に選んだシナリオを current に保存し、登録の無い ID は無視する', () => {
    const store = memoryStore()
    expect(loadCurrent([clocktower, dummy], store)).toBeNull()
    saveCurrent('dummy', store)
    expect(store.data.get('clocktower-mystery:current')).toBe('dummy')
    expect(loadCurrent([clocktower, dummy], store)).toBe('dummy')
    // 公開を戻して、そのシナリオが無くなった場合
    expect(loadCurrent([clocktower], store)).toBeNull()
  })

  it('ストレージが使えなくても落ちず、初期状態で遊べる', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
      removeItem: () => {},
    }
    expect(loadState(clocktower, broken)).toEqual(initialState(clocktower))
    expect(() => saveState(clocktower, initialState(clocktower), broken)).not.toThrow()
    expect(loadCurrent([clocktower], broken)).toBeNull()
    expect(() => saveCurrent('clocktower', broken)).not.toThrow()
  })
})

describe('同じ事件を開いた 2 つのタブからの保存', () => {
  const play = (state: GameState, actions: Action[]) =>
    actions.reduce(reducerFor(clocktower), state)
  /** 保存済みの進行と手元の進行の両方を踏まえて「はじめから」を押す */
  const reset = (state: GameState, store: KeyValueStore): Action => ({
    type: 'reset',
    generation: nextGeneration(clocktower, state, store),
  })

  it('古い状態から交互に保存しても、どちらかのタブで解いた謎・証拠・記録が消えない', () => {
    const store = memoryStore()
    // 2 つのタブが、同じ保存データを読み込んで開く
    const tabA = loadState(clocktower, store)
    const tabB = loadState(clocktower, store)

    const a1 = play(tabA, [
      { type: 'solve', id: 'p1' },
      { type: 'hint', id: 'p3' },
    ])
    saveState(clocktower, a1, store)
    // B は A の保存を読み直さないまま操作して保存する
    const b1 = play(tabB, [
      { type: 'move', to: 'study' },
      { type: 'solve', id: 'p2' },
      { type: 'hint', id: 'p1' },
      { type: 'mistake', id: 'p3' },
      { type: 'mistake', id: 'p3' },
    ])
    saveState(clocktower, b1, store)
    // A も B の保存を読み直さないまま操作して保存する
    const a2 = play(a1, [
      { type: 'move', to: 'library' },
      { type: 'hint', id: 'p3' },
    ])
    saveState(clocktower, a2, store)

    const s = loadState(clocktower, store)
    expect(s.solved).toEqual(['p1', 'p2'])
    expect(s.evidence).toEqual(['case', 'shoes', 'lefties'])
    expect(s.seen).toEqual(['p1', 'p2'])
    expect(s.visited).toEqual(['hall', 'study', 'library'])
    // B が p1 のヒントを開いたのは A が p1 を解いた後なので、数えない
    expect(s.hintsUsed).toEqual({ p3: 2 })
    expect(s.mistakes).toEqual({ p3: 2 })
    // 今いる部屋は、最後に保存したタブのもの
    expect(s.room).toBe('library')
  })

  it('「はじめから」で初期化した進行は、他のタブの古い状態から保存しても復活しない', () => {
    const store = memoryStore()
    saveState(
      clocktower,
      play(initialState(clocktower), [
        { type: 'solve', id: 'p1' },
        { type: 'solve', id: 'p2' },
      ]),
      store,
    )
    const tabA = loadState(clocktower, store)
    const tabB = loadState(clocktower, store)

    saveState(clocktower, play(tabA, [reset(tabA, store)]), store)
    // B は初期化を知らないまま操作して保存する
    saveState(
      clocktower,
      play(tabB, [
        { type: 'move', to: 'study' },
        { type: 'solve', id: 'p4' },
      ]),
      store,
    )

    const s = loadState(clocktower, store)
    expect(s.solved).toEqual([])
    expect(s.visited).toEqual(['hall'])
    expect(s.generation).toBe(1)
    expect(scenarioStatus(clocktower, s)).toEqual({ kind: 'new' })
  })

  it('別のタブが先に何度初期化していても、古いタブの「はじめから」はその進行と混ざらない', () => {
    const store = memoryStore()
    const tabA = loadState(clocktower, store)
    // B が「はじめから」を 2 回押してから謎を解く
    let tabB = loadState(clocktower, store)
    for (let i = 0; i < 2; i++) {
      tabB = play(tabB, [reset(tabB, store)])
      saveState(clocktower, tabB, store)
    }
    saveState(clocktower, play(tabB, [{ type: 'solve', id: 'p1' }]), store)

    // A は B の初期化を知らないまま「はじめから」を押して、謎を解く
    const a1 = play(tabA, [reset(tabA, store), { type: 'solve', id: 'p2' }])
    saveState(clocktower, a1, store)

    const s = loadState(clocktower, store)
    expect(s.solved).toEqual(['p2'])
    expect(s.generation).toBe(3)
  })

  it('古いタブの保存で「解決済み」と開始の記録が消えない', () => {
    const store = memoryStore()
    const stale = loadState(clocktower, store)
    saveState(
      clocktower,
      { ...stale, started: true, solved: clocktower.puzzleOrder, cleared: true },
      store,
    )
    saveState(clocktower, stale, store)

    const s = loadState(clocktower, store)
    expect(s.cleared).toBe(true)
    expect(s.started).toBe(true)
  })

  it('別のタブで解いた後の誤答・ヒントは数えず、解く前の分は残す', () => {
    const store = memoryStore()
    const tabA = loadState(clocktower, store)
    // B は p1 を解く前に、ヒントと誤答を 1 回ずつ記録する
    const b1 = play(loadState(clocktower, store), [
      { type: 'hint', id: 'p1' },
      { type: 'mistake', id: 'p1' },
    ])
    saveState(clocktower, b1, store)
    saveState(clocktower, play(tabA, [{ type: 'solve', id: 'p1' }]), store)
    // B は A が解いたことを知らないまま、同じ謎でヒントと誤答を重ねる
    const b2 = play(b1, [
      { type: 'hint', id: 'p1' },
      { type: 'mistake', id: 'p1' },
    ])
    saveState(clocktower, b2, store)

    const s = loadState(clocktower, store)
    expect(s.hintsUsed).toEqual({ p1: 1 })
    expect(s.mistakes).toEqual({ p1: 1 })
  })

  it('壊れた保存データには合わせず、手元の状態で上書きする', () => {
    const store = memoryStore({ 'clocktower-mystery:v1': '{壊れた' })
    // 開始の部屋と最初の証拠を持たない進行（更新前の版が書いた保存データから読み込める）
    const state = { ...initialState(clocktower), room: 'study', visited: ['study'], evidence: [] }
    saveState(clocktower, state, store)
    expect(JSON.parse(store.data.get('clocktower-mystery:v1')!)).toEqual(state)
  })
})

describe('読み込み時の ID の検証', () => {
  it('シナリオに無い部屋・謎・証拠の ID を取り除き、部屋は開始の部屋へ戻す', () => {
    const raw = JSON.stringify({
      started: true,
      room: 'no-such-room',
      visited: ['hall', 'no-such-room', 'study'],
      solved: ['p1', 'q99'],
      evidence: ['case', 'ghost'],
      hintsUsed: { p1: 1, q99: 2 },
      mistakes: { q99: 1, p2: 1 },
      cleared: true,
    })
    const s = parseSave(raw, clocktower)
    expect(s.room).toBe(clocktower.startRoom)
    expect(s.visited).toEqual(['hall', 'study'])
    expect(s.solved).toEqual(['p1'])
    expect(s.evidence).toEqual(['case'])
    expect(s.hintsUsed).toEqual({ p1: 1 })
    expect(s.mistakes).toEqual({ p2: 1 })
    // 最後の謎が解けていないので、解決済みにはしない
    expect(s.cleared).toBe(false)
  })

  it('型の合わない項目は初期値に戻し、壊れたデータは初期状態にする', () => {
    const s = parseSave(
      JSON.stringify({ solved: 'p1', hintsUsed: [1], room: 5, generation: -1 }),
      clocktower,
    )
    expect(s).toEqual(initialState(clocktower))
    for (const raw of ['null', '42', '[]', '"x"', '{壊れた', '']) {
      expect(parseSave(raw, clocktower)).toEqual(initialState(clocktower))
    }
  })

  it('別のシナリオの保存データを読んでも、そのシナリオに存在する ID だけが残る', () => {
    const other = { ...initialState(clocktower), room: 'hall', solved: ['p1'] }
    const s = parseSave(JSON.stringify(other), {
      ...dummy,
      rooms: { study: clocktower.rooms.study },
    })
    expect(s.room).toBe('study')
    expect(s.visited).toEqual(['study'])
  })
})

describe('シナリオ選択の一覧', () => {
  const html = (store: ReturnType<typeof memoryStore>, currentId: string | null) =>
    renderToStaticMarkup(
      ScenarioSelect({
        entries: [clocktower, dummy].map((scenario) => ({
          scenario,
          status: scenarioStatus(scenario, loadState(scenario, store)),
        })),
        currentId,
        onSelect: () => {},
      }),
    )

  it('各シナリオの題名・難易度・状態を出す', () => {
    const store = memoryStore({
      'clocktower-mystery:v1': JSON.stringify({ started: true, solved: ['p1', 'p2', 'p3'] }),
    })
    const out = html(store, 'dummy')
    expect(out).toContain(clocktower.title)
    expect(out).toContain('ダミーの事件')
    expect(out).toContain('進行中')
    expect(out).toContain('解いた謎 3/10')
    expect(out).toContain('未着手')
    expect(out).toContain('難易度 2 / 3')
    expect(out).toContain('難易度 3 / 3')
    expect(out).toContain('前回')
  })

  it('解決済みはランクを出す', () => {
    const store = memoryStore({
      'clocktower-mystery:dummy:v1': JSON.stringify({
        started: true,
        solved: dummy.puzzleOrder,
        cleared: true,
      }),
    })
    expect(html(store, null)).toContain('解決済み')
    expect(html(store, null)).toContain('名探偵')
  })

  it('本番に登録したシナリオには、ダミーを含めない', () => {
    expect(SCENARIOS.map((s) => s.id)).not.toContain('dummy')
  })
})
