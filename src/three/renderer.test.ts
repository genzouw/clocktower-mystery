import { describe, expect, it } from 'vitest'
import { WebGLUnavailableError } from '../components/crash'
import { createRenderer } from './renderer'

/** getContext が常に null を返す canvas。GPU が使えない、WebGL が無効なブラウザを模す */
const canvasWithoutWebGL = () =>
  ({
    getContext: () => null,
    addEventListener: () => {},
    removeEventListener: () => {},
    setAttribute: () => {},
  }) as unknown as HTMLCanvasElement

describe('createRenderer', () => {
  it('WebGL のコンテキストを作れないと、three の例外を WebGLUnavailableError に包んで投げる', () => {
    let thrown: unknown
    try {
      createRenderer({ canvas: canvasWithoutWebGL() })
    } catch (e) {
      thrown = e
    }
    expect(thrown).toBeInstanceOf(WebGLUnavailableError)
    expect(String((thrown as Error).cause)).toContain('Error creating WebGL context')
  })
})
