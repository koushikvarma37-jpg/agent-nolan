import styles from './TypingIndicator.module.css'

export function TypingIndicator() {
  return (
    <div className={styles.indicatorContainer}>
      <div className={`glass-panel ${styles.bubble}`}>
        <span className={styles.dot}></span>
        <span className={styles.dot}></span>
        <span className={styles.dot}></span>
      </div>
    </div>
  )
}
