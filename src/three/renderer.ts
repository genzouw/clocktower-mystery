import { WebGLRenderer, type WebGLRendererParameters } from 'three'
import { WebGLUnavailableError } from '../components/crash'

/**
 * Canvas の gl に渡す、レンダラーを作る関数。R3F の既定値（defaults）に、この館の描画設定を重ねる。
 * WebGL のコンテキストを作れないときの例外は WebGLUnavailableError に包み、
 * エラー境界が「再読み込みでは直らない失敗」として見分けられるようにする
 */
export function createRenderer(defaults: WebGLRendererParameters): WebGLRenderer {
  try {
    return new WebGLRenderer({ ...defaults, antialias: true, powerPreference: 'high-performance' })
  } catch (cause) {
    throw new WebGLUnavailableError(cause)
  }
}
