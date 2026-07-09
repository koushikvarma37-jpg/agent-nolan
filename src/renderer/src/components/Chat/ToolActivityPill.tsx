import styles from './ToolActivityPill.module.css'

interface ToolActivityPillProps {
  activity: {
    tool: string
    args: any
    status: 'running' | 'done' | 'error'
    result?: string
  }
}

const TOOL_LABELS: Record<string, string> = {
  read_file: '📄 Reading file',
  write_file: '✏️ Writing file',
  append_to_file: '📝 Appending to file',
  list_directory: '📁 Listing directory',
  create_directory: '📁 Creating directory',
  delete_file: '🗑️ Deleting file',
  delete_directory: '🗑️ Deleting directory',
  move_file: '📦 Moving file',
  copy_file: '📋 Copying file',
  search_files: '🔍 Searching files',
  search_in_files: '🔎 Searching in files',
  get_file_info: 'ℹ️ Getting file info',
  execute_terminal: '⚡ Running command',
  get_system_info: '💻 Getting system info',
  get_disk_usage: '💾 Checking disk usage',
  get_running_processes: '📊 Listing processes',
  kill_process: '⛔ Killing process',
  get_environment_variable: '🔧 Reading env variable',
  open_url: '🌐 Opening URL'
}

function getToolSummary(tool: string, args: any): string {
  const label = TOOL_LABELS[tool] || `🔧 ${tool}`
  
  switch (tool) {
    case 'read_file':
    case 'write_file':
    case 'append_to_file':
    case 'delete_file':
    case 'get_file_info':
      return args?.path ? `${label}: ${shortenPath(args.path)}` : label
    case 'list_directory':
    case 'create_directory':
    case 'delete_directory':
      return args?.path ? `${label}: ${shortenPath(args.path)}` : label
    case 'search_files':
      return `${label}: "${args?.pattern}" in ${shortenPath(args?.directory)}`
    case 'search_in_files':
      return `${label}: "${args?.query}" in ${shortenPath(args?.directory)}`
    case 'move_file':
    case 'copy_file':
      return `${label}: ${shortenPath(args?.sourcePath)} → ${shortenPath(args?.destinationPath)}`
    case 'execute_terminal':
      return `${label}: \`${truncate(args?.command, 60)}\``
    case 'kill_process':
      return `${label}: PID ${args?.pid}`
    case 'get_environment_variable':
      return `${label}: ${args?.name}`
    case 'open_url':
      return `${label}: ${truncate(args?.url, 50)}`
    default:
      return label
  }
}

function shortenPath(p: string | undefined): string {
  if (!p) return '...'
  const parts = p.replace(/\\/g, '/').split('/')
  if (parts.length <= 3) return parts.join('/')
  return `.../${parts.slice(-2).join('/')}`
}

function truncate(s: string | undefined, max: number): string {
  if (!s) return '...'
  return s.length > max ? s.substring(0, max) + '…' : s
}

export function ToolActivityPill({ activity }: ToolActivityPillProps) {
  const summary = getToolSummary(activity.tool, activity.args)
  const statusClass = styles[activity.status] || ''

  return (
    <div className={`${styles.pill} ${statusClass}`}>
      <span className={styles.spinner}>
        {activity.status === 'running' && '⟳'}
        {activity.status === 'done' && '✓'}
        {activity.status === 'error' && '✕'}
      </span>
      <span className={styles.label}>{summary}</span>
    </div>
  )
}
