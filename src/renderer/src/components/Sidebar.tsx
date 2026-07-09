import styles from './Sidebar.module.css'

export interface ChatSessionMeta {
  id: string
  title: string
  createdAt: string
  messageCount: number
}

interface SidebarProps {
  sessions: ChatSessionMeta[]
  activeSessionId: string | null
  onNewSession: () => void
  onSelectSession: (id: string) => void
  onDeleteSession: (id: string, e: React.MouseEvent) => void
  isOpen: boolean
  setIsOpen: (open: boolean) => void
}

export function Sidebar({ 
  sessions, 
  activeSessionId, 
  onNewSession, 
  onSelectSession, 
  onDeleteSession,
  isOpen,
  setIsOpen
}: SidebarProps) {
  
  return (
    <>
      <button 
        className={`${styles.toggleButton} ${isOpen ? styles.open : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        title="Toggle Sidebar"
      >
        ☰
      </button>

      <div className={`${styles.sidebar} ${isOpen ? styles.open : ''}`}>
        <div className={styles.header}>
          <h2>Chat History</h2>
          <button className={styles.newChatBtn} onClick={onNewSession}>
            + New
          </button>
        </div>

        <div className={styles.sessionList}>
          {sessions.length === 0 ? (
            <div className={styles.emptyState}>No recent chats</div>
          ) : (
            sessions.map(session => (
              <div 
                key={session.id} 
                className={`${styles.sessionItem} ${session.id === activeSessionId ? styles.active : ''}`}
                onClick={() => onSelectSession(session.id)}
              >
                <div className={styles.sessionContent}>
                  <div className={styles.sessionTitle}>{session.title}</div>
                  <div className={styles.sessionDate}>
                    {new Date(session.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <button 
                  className={styles.deleteBtn}
                  onClick={(e) => onDeleteSession(session.id, e)}
                  title="Delete chat"
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  )
}
