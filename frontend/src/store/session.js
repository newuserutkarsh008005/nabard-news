import { create } from 'zustand'

export const useSession = create(set => ({
  token: '',
  setToken: token => set({ token }),
  clear: () => set({ token: '' })
}))
