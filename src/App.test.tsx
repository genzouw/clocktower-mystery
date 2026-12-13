// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { clocktower } from './game/scenarios/clocktower'
import type { Scenario } from './game/types'

// 3D のチャンクを読み込めない状態（デプロイで古いチャンクが消えた、通信が途切れた）を模す
vi.mock('./three/World3D', () => {
  throw new TypeError('Failed to fetch dynamically imported module')
})

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
  localStorage.clear()
})

function render(scenarios: Scenario[]): HTMLElement {
  const container = document.createElement('div')
  document.body.append(container)
  // 境界が受け止めた例外を、React が既定で console.error に出すのを止める
  root = createRoot(container, { onCaughtError: () => {} })
  act(() => root?.render(<App scenarios={scenarios} />))
  return container
}

async function click(container: HTMLElement, selector: string, text?: string) {
  const button = [...container.querySelectorAll<HTMLElement>(selector)].find(
    (b) => text === undefined || b.textContent === text,
  )
  if (!button) throw new Error(`押すボタンが無い: ${selector} ${text ?? ''}`)
  await act(async () => button.click())
}

/** タイトル画面を描くと例外を投げるシナリオ。遊んでいる間の想定外の失敗を模す */
const broken: Scenario = Object.defineProperty({ ...clocktower, id: 'broken' }, 'titleLines', {
  get() {
    throw new Error('壊れたシナリオ')
  },
})

const alertTitle = (container: HTMLElement) =>
  container.querySelector('[role="alert"] h1')?.textContent

describe('App のエラー境界', () => {
  it('遊んでいる間に例外が出ると、白い画面ではなく案内を出し、事件ファイルへ戻れる', async () => {
    const container = render([broken])
    await click(container, '[data-scenario="broken"]')
    expect(alertTitle(container)).toBe('問題が起きて、表示を続けられなかった')

    await click(container, 'button', '事件ファイルへ戻る')
    expect(container.querySelector('h1')?.textContent).toBe('時計塔ミステリー 事件ファイル')
  })

  it('3D のチャンクを読み込めないと、再読み込みを促す', async () => {
    const container = render([clocktower])
    await click(container, `[data-scenario="${clocktower.id}"]`)
    await click(container, 'button', '館に入る')
    await vi.waitFor(() => expect(alertTitle(container)).toBe('館の扉が開かなかった'))
    expect(container.textContent).toContain('再読み込み')
  })
})
