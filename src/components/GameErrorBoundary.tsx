import { Component, Fragment, type ReactNode } from 'react'
import { CRASH_COPY, crashKind, type CrashKind } from './crash'
import './Title.css'

interface Props {
  children: ReactNode
  /** シナリオの一覧へ戻る */
  onExit: () => void
}

/**
 * 遊んでいる間に描画で投げられた例外を受け止め、白い画面の代わりに理由と戻る操作を出す。
 * 一覧へ戻ると App がこの境界ごと外す。ただしチャンクの読み込み失敗は lazy が保持するため、再読み込みするまで残る
 */
export class GameErrorBoundary extends Component<Props, { crash: CrashKind | null }> {
  state: { crash: CrashKind | null } = { crash: null }

  static getDerivedStateFromError(error: unknown) {
    return { crash: crashKind(error) }
  }

  render() {
    const { crash } = this.state
    if (crash === null) return this.props.children
    return <CrashScreen kind={crash} onExit={this.props.onExit} />
  }
}

function CrashScreen({ kind, onExit }: { kind: CrashKind; onExit: () => void }) {
  const copy = CRASH_COPY[kind]
  return (
    <div className="screen title-screen" role="alert">
      <div className="title-emoji" aria-hidden="true">
        🕯️
      </div>
      <h1>{copy.title}</h1>
      <p className="lead">
        {copy.lines.map((line, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </p>
      {copy.reload && (
        <button className="btn primary big" onClick={() => window.location.reload()}>
          再読み込み
        </button>
      )}
      <button className={copy.reload ? 'btn ghost' : 'btn primary big'} onClick={onExit}>
        事件ファイルへ戻る
      </button>
    </div>
  )
}
