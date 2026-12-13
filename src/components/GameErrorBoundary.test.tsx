// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ChunkLoadError, WebGLUnavailableError } from './crash'
import { GameErrorBoundary } from './GameErrorBoundary'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

function render(node: React.ReactNode): HTMLElement {
  const container = document.createElement('div')
  document.body.append(container)
  // 境界が受け止めた例外を、React が既定で console.error に出すのを止める
  root = createRoot(container, { onCaughtError: () => {} })
  act(() => root?.render(node))
  return container
}

function Thrower({ error }: { error: unknown }): React.ReactNode {
  throw error
}

const buttons = (container: HTMLElement) =>
  [...container.querySelectorAll('button')].map((b) => b.textContent)

describe('GameErrorBoundary', () => {
  it('子が例外を投げなければ、子をそのまま描画する', () => {
    const container = render(
      <GameErrorBoundary onExit={() => {}}>
        <p>館の中</p>
      </GameErrorBoundary>,
    )
    expect(container.textContent).toBe('館の中')
  })

  const cases = [
    {
      name: 'チャンクを読み込めないと、再読み込みを促す',
      error: new ChunkLoadError(new TypeError('Failed to fetch dynamically imported module')),
      title: '館の扉が開かなかった',
      text: '再読み込みすると、保存した進行から続けられます',
      buttons: ['再読み込み', '事件ファイルへ戻る'],
    },
    {
      name: 'WebGL を作れないと、3D を表示できない理由と戻る操作だけを出す',
      error: new WebGLUnavailableError(new Error('Error creating WebGL context.')),
      title: 'このブラウザでは 3D を表示できない',
      text: '再読み込みしても直りません',
      buttons: ['事件ファイルへ戻る'],
    },
    {
      name: 'それ以外の例外では、再読み込みと戻る操作を出す',
      error: new Error('想定外の失敗'),
      title: '問題が起きて、表示を続けられなかった',
      text: '再読み込みすると、保存した進行から続けられます',
      buttons: ['再読み込み', '事件ファイルへ戻る'],
    },
  ]
  for (const c of cases) {
    it(c.name, () => {
      const container = render(
        <GameErrorBoundary onExit={() => {}}>
          <Thrower error={c.error} />
        </GameErrorBoundary>,
      )
      const alert = container.querySelector('[role="alert"]')
      expect(alert?.querySelector('h1')?.textContent).toBe(c.title)
      expect(alert?.textContent).toContain(c.text)
      expect(buttons(container)).toEqual(c.buttons)
    })
  }

  it('「事件ファイルへ戻る」で onExit を呼ぶ', () => {
    let exited = 0
    const container = render(
      <GameErrorBoundary onExit={() => exited++}>
        <Thrower error={new Error('想定外の失敗')} />
      </GameErrorBoundary>,
    )
    const back = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === '事件ファイルへ戻る',
    )
    act(() => back?.click())
    expect(exited).toBe(1)
  })
})
