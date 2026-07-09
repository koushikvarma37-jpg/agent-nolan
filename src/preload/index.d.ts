import { ElectronAPI } from '@electron-toolkit/preload'

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      sendMessage: (message: string) => void
      onStreamToken: (callback: (token: string) => void) => () => void
      onStreamDone: (callback: () => void) => () => void
      onToolActivity: (callback: (activity: { tool: string; args: any; status: string; result?: string }) => void) => () => void
      newSession: () => Promise<{ id: string; title: string; createdAt: string }>
      listSessions: () => Promise<Array<{ id: string; title: string; createdAt: string; messageCount: number }>>
      loadSession: (sessionId: string) => Promise<{ messages: any[]; title: string }>
      deleteSession: (sessionId: string) => Promise<{ success: boolean }>
      onSessionUpdated: (callback: (session: { id: string; title: string }) => void) => () => void
      onApprovalRequest: (callback: (request: { tool: string, args: any }) => void) => () => void
      grantApproval: (approved: boolean) => void
    }
  }
}
