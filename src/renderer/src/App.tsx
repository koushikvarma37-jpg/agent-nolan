import { useState, useEffect } from 'react'
import styles from './App.module.css'
import { MessageList, Message } from './components/Chat/MessageList'
import { InputBar } from './components/Chat/InputBar'
import { TypingIndicator } from './components/Chat/TypingIndicator'
import { ApprovalModal } from './components/ApprovalModal'
import { ToolActivityPill } from './components/Chat/ToolActivityPill'
import { Sidebar, ChatSessionMeta } from './components/Sidebar'

export interface ToolActivity {
  tool: string
  args: any
  status: 'running' | 'done' | 'error'
  result?: string
}

const DEFAULT_WELCOME: Message = {
  id: 'welcome',
  role: 'agent',
  content: 'Hello. I am **Agent Nolan** — your local AI assistant. I have full access to your file system, terminal, and system tools.\n\nWhat would you like me to do?'
}

function App(): React.JSX.Element {
  const [messages, setMessages] = useState<Message[]>([DEFAULT_WELCOME])
  const [isTyping, setIsTyping] = useState(false)
  const [approvalRequest, setApprovalRequest] = useState<{ tool: string; args: any } | null>(null)
  const [toolActivities, setToolActivities] = useState<ToolActivity[]>([])
  
  // Sidebar & History State
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [sessions, setSessions] = useState<ChatSessionMeta[]>([])
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)

  // Load sessions on mount
  useEffect(() => {
    if (window.api) {
      window.api.listSessions().then(setSessions)
    }
  }, [])

  useEffect(() => {
    if (!window.api) return

    const unsubscribeStream = window.api.onStreamToken((token: string) => {
      setMessages((prev) => {
        const newMsgs = [...prev]
        if (newMsgs.length > 0 && newMsgs[newMsgs.length - 1].role === 'agent') {
          newMsgs[newMsgs.length - 1].content += token
        } else {
          newMsgs.push({
            id: Date.now().toString(),
            role: 'agent',
            content: token
          })
        }
        return newMsgs
      })
    })

    const unsubscribeDone = window.api.onStreamDone(() => {
      setIsTyping(false)
      setToolActivities([])
      setMessages((prev) => {
        const lastMsg = prev[prev.length - 1]
        if (lastMsg && lastMsg.id === 'stream') {
          return [
            ...prev.slice(0, -1),
            { ...lastMsg, id: `msg-${Date.now()}` }
          ]
        }
        return prev
      })
      // Refresh session list to update message count
      window.api.listSessions().then(setSessions)
    })

    const unsubscribeToolActivity = window.api.onToolActivity((activity) => {
      const typedActivity: ToolActivity = {
        ...activity,
        status: activity.status as ToolActivity['status']
      }
      setToolActivities((prev) => {
        const existingIndex = prev.findIndex(
          a => a.tool === typedActivity.tool && JSON.stringify(a.args) === JSON.stringify(typedActivity.args) && a.status === 'running'
        )
        if (existingIndex >= 0) {
          const updated = [...prev]
          updated[existingIndex] = typedActivity
          return updated
        }
        return [...prev, typedActivity]
      })
    })

    const unsubscribeApproval = window.api.onApprovalRequest((req) => {
      setApprovalRequest(req)
    })

    const unsubscribeSessionUpdated = window.api.onSessionUpdated((updatedSession) => {
      setSessions(prev => {
        const exists = prev.find(s => s.id === updatedSession.id)
        if (exists) {
          return prev.map(s => s.id === updatedSession.id ? { ...s, title: updatedSession.title } : s)
        } else {
          // If it's a new session that wasn't in the list, refresh the whole list
          window.api.listSessions().then(setSessions)
          return prev
        }
      })
    })

    return () => {
      unsubscribeStream()
      unsubscribeDone()
      unsubscribeToolActivity()
      unsubscribeApproval()
      unsubscribeSessionUpdated()
    }
  }, [])

  const handleNewSession = async () => {
    if (window.api) {
      const session = await window.api.newSession()
      setActiveSessionId(session.id)
      setMessages([DEFAULT_WELCOME])
      const updated = await window.api.listSessions()
      setSessions(updated)
      setIsSidebarOpen(false)
    }
  }

  const handleSelectSession = async (id: string) => {
    if (window.api) {
      const data = await window.api.loadSession(id)
      setActiveSessionId(id)
      
      if (data.messages && data.messages.length > 0) {
        const loadedMessages = data.messages.map((m: any, i: number) => ({
          id: `history-${i}`,
          role: m.role,
          content: m.content
        }))
        setMessages(loadedMessages)
      } else {
        setMessages([DEFAULT_WELCOME])
      }
      setIsSidebarOpen(false)
    }
  }

  const handleDeleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (window.api) {
      await window.api.deleteSession(id)
      const updated = await window.api.listSessions()
      setSessions(updated)
      if (activeSessionId === id) {
        setActiveSessionId(null)
        setMessages([DEFAULT_WELCOME])
      }
    }
  }

  const handleSendMessage = (content: string) => {
    const newUserMsg: Message = { id: Date.now().toString(), role: 'user', content }
    setMessages((prev) => [...prev, newUserMsg])
    
    if (window.api) {
      window.api.sendMessage(content)
      setIsTyping(true)
      setToolActivities([])
    } else {
      setIsTyping(true)
      setTimeout(() => {
        setMessages((prev) => [
          ...prev, 
          { id: Date.now().toString(), role: 'agent', content: 'Mocked response' }
        ])
        setIsTyping(false)
      }, 1000)
    }
  }

  const handleApproval = (approved: boolean) => {
    if (window.api) {
      window.api.grantApproval(approved)
    }
    setApprovalRequest(null)
  }

  return (
    <div className={styles.appContainer}>
      <Sidebar 
        sessions={sessions}
        activeSessionId={activeSessionId}
        onNewSession={handleNewSession}
        onSelectSession={handleSelectSession}
        onDeleteSession={handleDeleteSession}
        isOpen={isSidebarOpen}
        setIsOpen={setIsSidebarOpen}
      />

      <header className={styles.header}>
        <h1>Agent Nolan</h1>
        <p className={styles.subtitle}>System Online</p>
      </header>
      
      <main className={styles.mainContent}>
        <MessageList messages={messages} />
        
        {toolActivities.length > 0 && (
          <div className={styles.toolActivityFeed}>
            {toolActivities.map((activity, i) => (
              <ToolActivityPill key={`${activity.tool}-${i}`} activity={activity} />
            ))}
          </div>
        )}

        {isTyping && !approvalRequest && toolActivities.every(a => a.status !== 'running') && <TypingIndicator />}
        <InputBar onSendMessage={handleSendMessage} isTyping={isTyping || !!approvalRequest} />
      </main>

      {approvalRequest && (
        <ApprovalModal 
          request={approvalRequest} 
          onApprove={() => handleApproval(true)} 
          onDeny={() => handleApproval(false)} 
        />
      )}
    </div>
  )
}

export default App
