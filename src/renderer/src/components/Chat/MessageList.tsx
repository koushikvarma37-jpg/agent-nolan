import { useEffect, useRef } from 'react'
import styles from './MessageList.module.css'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export interface Message {
  id: string
  role: 'user' | 'agent' | 'system'
  content: string
}

interface MessageListProps {
  messages: Message[]
}

export function MessageList({ messages }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  return (
    <div className={styles.messageList}>
      {messages.map((msg) => (
        <div key={msg.id} className={`${styles.messageWrapper} ${styles[msg.role]}`}>
          <div className={`${styles.messageBubble} ${msg.role === 'agent' ? 'glass-panel' : ''}`}>
            {msg.role === 'agent' && <div className={styles.avatar}>A</div>}
            {msg.role === 'user' && <div className={styles.avatar}>U</div>}
            <div className={styles.content}>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {msg.content}
              </ReactMarkdown>
            </div>
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  )
}
