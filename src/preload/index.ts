import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

// Custom APIs for renderer
const api = {
  // Agent Communication
  sendMessage: (message: string) => ipcRenderer.send('agent:send-message', message),
  onStreamToken: (callback: (token: string) => void) => {
    const subscription = (_event: any, token: string) => callback(token)
    ipcRenderer.on('agent:stream-token', subscription)
    return () => ipcRenderer.removeListener('agent:stream-token', subscription)
  },
  onStreamDone: (callback: () => void) => {
    const subscription = () => callback()
    ipcRenderer.on('agent:stream-done', subscription)
    return () => ipcRenderer.removeListener('agent:stream-done', subscription)
  },

  // Tool Activity Feed
  onToolActivity: (callback: (activity: { tool: string; args: any; status: string; result?: string }) => void) => {
    const subscription = (_event: any, activity: any) => callback(activity)
    ipcRenderer.on('agent:tool-activity', subscription)
    return () => ipcRenderer.removeListener('agent:tool-activity', subscription)
  },
  
  // Chat History
  newSession: () => ipcRenderer.invoke('chat:new-session'),
  listSessions: () => ipcRenderer.invoke('chat:list-sessions'),
  loadSession: (sessionId: string) => ipcRenderer.invoke('chat:load-session', sessionId),
  deleteSession: (sessionId: string) => ipcRenderer.invoke('chat:delete-session', sessionId),
  onSessionUpdated: (callback: (session: { id: string; title: string }) => void) => {
    const subscription = (_event: any, session: any) => callback(session)
    ipcRenderer.on('chat:session-updated', subscription)
    return () => ipcRenderer.removeListener('chat:session-updated', subscription)
  },

  // HITL Safety
  onApprovalRequest: (callback: (request: { tool: string, args: any }) => void) => {
    const subscription = (_event: any, request: { tool: string, args: any }) => callback(request)
    ipcRenderer.on('system:request-approval', subscription)
    return () => ipcRenderer.removeListener('system:request-approval', subscription)
  },
  grantApproval: (approved: boolean) => ipcRenderer.send('system:grant-approval', approved)
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
