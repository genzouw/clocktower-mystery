/**
 * 遊んでいる間の失敗を、例外の発生源で包んで見分ける。
 * エラー境界は種類ごとに、再読み込みで直るかどうかを書き分ける
 */

/** 3D の部品（World3D のチャンク）を読み込めなかった。デプロイで古いチャンクが消えたか、通信が途切れた */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super('3D の部品を読み込めなかった', { cause })
    this.name = 'ChunkLoadError'
  }
}

/** WebGL のコンテキストを作れなかった。同じブラウザで再読み込みしても直らない */
export class WebGLUnavailableError extends Error {
  constructor(cause: unknown) {
    super('WebGL のコンテキストを作れなかった', { cause })
    this.name = 'WebGLUnavailableError'
  }
}

export type CrashKind = 'chunk' | 'webgl' | 'unknown'

export function crashKind(error: unknown): CrashKind {
  if (error instanceof ChunkLoadError) return 'chunk'
  if (error instanceof WebGLUnavailableError) return 'webgl'
  return 'unknown'
}

export interface CrashCopy {
  title: string
  lines: string[]
  /** 再読み込みで直る見込みがあり、「再読み込み」のボタンを出す */
  reload: boolean
}

export const CRASH_COPY: Record<CrashKind, CrashCopy> = {
  chunk: {
    title: '館の扉が開かなかった',
    lines: [
      'ゲームが更新されたか通信が途切れたため、3D の画面を読み込めませんでした。',
      '再読み込みすると、保存した進行から続けられます。',
    ],
    reload: true,
  },
  webgl: {
    title: 'このブラウザでは 3D を表示できない',
    lines: [
      'この端末やブラウザでは、3D の表示（WebGL）を使えませんでした。再読み込みしても直りません。',
      'ブラウザの設定でハードウェアアクセラレーションを有効にするか、別のブラウザで遊んでください。進行はこのブラウザに保存されたままです。',
    ],
    reload: false,
  },
  unknown: {
    title: '問題が起きて、表示を続けられなかった',
    lines: ['再読み込みすると、保存した進行から続けられます。'],
    reload: true,
  },
}
