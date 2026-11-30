// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useMapProgress } from './useMapProgress'

const mocks = vi.hoisted(() => ({
  session: {enabled:true, status:'authenticated', user:{id:'first'}, client:{requestClient:{}}},
  get:vi.fn(), set:vi.fn(), clear:vi.fn(),
}))
vi.mock('@gamemap/auth', () => ({useAuth:() => mocks.session}))
vi.mock('@gamemap/api-core', () => ({getMapProgress:mocks.get,setMapMarkerProgress:mocks.set,clearMapProgress:mocks.clear,result:(p:Promise<unknown>)=>p}))

it('isolates a late old-account read and only shows acknowledged writes',async()=>{
  let finish!: (v:{completed:string[]})=>void
  mocks.get.mockReturnValueOnce(new Promise(r=>{finish=r})).mockResolvedValue({completed:['other']})
  const hook=renderHook(()=>useMapProgress('palworld','MainWorld'))
  await waitFor(()=>expect(mocks.get).toHaveBeenCalledTimes(1))
  mocks.session.user={id:'second'}
  hook.rerender()
  await waitFor(()=>expect([...hook.result.current.completed]).toEqual(['other']))
  await act(async()=>finish({completed:['private-old']}))
  expect([...hook.result.current.completed]).toEqual(['other'])
  mocks.set.mockRejectedValueOnce(new Error('offline'))
  act(()=>hook.result.current.run('new-marker'))
  await waitFor(()=>expect(hook.result.current.error).toBe(true))
  expect(hook.result.current.completed.has('new-marker')).toBe(false)
  act(()=>hook.result.current.run())
  await waitFor(()=>expect(hook.result.current.error).toBe(false))
  hook.unmount()
})
