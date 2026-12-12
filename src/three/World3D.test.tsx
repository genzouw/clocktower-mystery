// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { clocktower } from '../game/scenarios/clocktower'
import { buildWorld } from '../game/world'
import { createRenderer } from './renderer'
import { World3D } from './World3D'

const canvas = vi.hoisted(() => ({ gl: undefined as unknown }))

// happy-dom には WebGL が無いため、Canvas は受け取った gl を控えるだけにする
vi.mock('@react-three/fiber', () => ({
  Canvas: (props: { gl: unknown }) => {
    canvas.gl = props.gl
    return null
  },
}))

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

describe('World3D', () => {
  it('Canvas のレンダラーを createRenderer で作る', () => {
    const root = createRoot(document.createElement('div'))
    act(() =>
      root.render(
        <World3D
          scenario={clocktower}
          world={buildWorld(clocktower)}
          room={clocktower.startRoom}
          solved={[]}
          paused={false}
          onRoomChange={() => {}}
          onHotspot={() => {}}
          onToast={() => {}}
          onFirstMove={() => {}}
        />,
      ),
    )

    // WebGL を作れないときの案内は、createRenderer が例外を包むことに依存する
    expect(canvas.gl).toBe(createRenderer)
    act(() => root.unmount())
  })
})
