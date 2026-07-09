import styles from './ApprovalModal.module.css'

interface ApprovalModalProps {
  request: { tool: string; args: any }
  onApprove: () => void
  onDeny: () => void
}

export function ApprovalModal({ request, onApprove, onDeny }: ApprovalModalProps) {
  return (
    <div className={styles.modalOverlay}>
      <div className={`glass-panel ${styles.modalContent}`}>
        <h2 className={styles.title}>Action Approval Required</h2>
        <p className={styles.description}>
          Agent Nolan is requesting permission to execute a sensitive action.
        </p>
        
        <div className={styles.details}>
          <div className={styles.toolName}><strong>Tool:</strong> {request.tool}</div>
          <pre className={styles.codeBlock}>
            {JSON.stringify(request.args, null, 2)}
          </pre>
        </div>

        <div className={styles.actions}>
          <button className={styles.denyButton} onClick={onDeny}>Deny</button>
          <button className={styles.approveButton} onClick={onApprove}>Approve</button>
        </div>
      </div>
    </div>
  )
}
