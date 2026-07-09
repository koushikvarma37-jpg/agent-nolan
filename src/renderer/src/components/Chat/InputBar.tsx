import { useState, FormEvent, KeyboardEvent } from 'react'
import styles from './InputBar.module.css'

interface InputBarProps {
  onSendMessage: (message: string) => void
  isTyping?: boolean
}

export function InputBar({ onSendMessage, isTyping }: InputBarProps) {
  const [input, setInput] = useState('')

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault()
    if (input.trim() && !isTyping) {
      onSendMessage(input.trim())
      setInput('')
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div className={styles.inputContainer}>
      <form onSubmit={handleSubmit} className={`glass-panel ${styles.inputForm}`}>
        <textarea
          className={styles.textarea}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask Agent Nolan..."
          rows={1}
          disabled={isTyping}
        />
        <button 
          type="submit" 
          className={styles.submitButton}
          disabled={!input.trim() || isTyping}
        >
          Send
        </button>
      </form>
    </div>
  )
}
