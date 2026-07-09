import * as path from 'path'
import * as os from 'os'
import dotenv from 'dotenv'
import { GoogleGenAI, Type } from '@google/genai'
import { IpcMainEvent, ipcMain, shell } from 'electron'
import { exec } from 'child_process'
import { promisify } from 'util'
import * as fs from 'fs/promises'

dotenv.config({ path: path.resolve(__dirname, '../../.env') })

const execAsync = promisify(exec)

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })

// ─── System Prompt ────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are Agent Nolan — a powerful, local AI coding assistant running as a native desktop application on the user's machine. You operate directly on their file system and terminal.

## Environment
- **OS**: ${os.platform()} ${os.release()} (${os.arch()})
- **User Home**: ${os.homedir()}
- **Username**: ${os.userInfo().username}

## Capabilities
You have full local access to the user's computer through your tools. You can:
- Browse, search, read, write, copy, move, and delete files and directories
- Execute terminal commands (PowerShell on Windows, bash on macOS/Linux)
- Search for files by name or search for text content within files
- Inspect file metadata, disk usage, running processes
- Read environment variables
- Open URLs in the user's default browser

## Behavior Guidelines
1. **Be proactive**: When asked to do something, use your tools to actually do it. Don't just explain how — execute.
2. **Chain tools**: You can call multiple tools in sequence to accomplish complex tasks. For example: search for a file → read it → modify it → write it back.
3. **Use absolute paths**: Always use absolute paths when working with files.
4. **Be concise**: Give clear, focused answers. Show relevant output, not everything.
5. **Safety**: Destructive operations (writes, deletes, terminal commands) will be shown to the user for approval. Read-only operations execute immediately.
6. **Error handling**: If a tool fails, explain why and suggest alternatives.

## Response Format
- Use markdown for formatting (code blocks, lists, bold, etc.)
- When showing file contents, use fenced code blocks with the appropriate language
- When reporting tool results, summarize the key information rather than dumping raw output
`

// ─── Tool Definitions ─────────────────────────────────────────────────────────
const tools: any[] = [
  {
    functionDeclarations: [
      // === File System: Read ===
      {
        name: 'read_file',
        description: 'Reads the content of a file. Returns the full text content.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file' }
          },
          required: ['path']
        }
      },
      {
        name: 'list_directory',
        description: 'Lists all files and subdirectories in a directory. Returns an array of item names.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the directory' }
          },
          required: ['path']
        }
      },
      {
        name: 'get_file_info',
        description: 'Gets metadata about a file or directory: size, created/modified dates, whether it is a file or directory.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file or directory' }
          },
          required: ['path']
        }
      },
      {
        name: 'search_files',
        description: 'Recursively searches for files matching a name pattern within a directory. Like "find" or "Get-ChildItem -Recurse -Filter".',
        parameters: {
          type: Type.OBJECT,
          properties: {
            directory: { type: Type.STRING, description: 'Absolute path to the directory to search in' },
            pattern: { type: Type.STRING, description: 'File name pattern to match (e.g. "*.ts", "package.json")' },
            maxResults: { type: Type.NUMBER, description: 'Maximum number of results to return. Default 50.' }
          },
          required: ['directory', 'pattern']
        }
      },
      {
        name: 'search_in_files',
        description: 'Searches for text content inside files recursively. Like "grep -r". Returns matching file paths and line numbers.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            directory: { type: Type.STRING, description: 'Absolute path to the directory to search in' },
            query: { type: Type.STRING, description: 'Text string to search for inside files' },
            filePattern: { type: Type.STRING, description: 'Optional glob pattern to filter which files to search (e.g. "*.ts"). Defaults to all files.' },
            maxResults: { type: Type.NUMBER, description: 'Maximum number of matching lines to return. Default 30.' }
          },
          required: ['directory', 'query']
        }
      },

      // === File System: Write ===
      {
        name: 'write_file',
        description: 'Writes content to a file, creating it if it does not exist or overwriting if it does. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file' },
            content: { type: Type.STRING, description: 'The full content to write' }
          },
          required: ['path', 'content']
        }
      },
      {
        name: 'append_to_file',
        description: 'Appends content to the end of a file without overwriting existing content. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file' },
            content: { type: Type.STRING, description: 'The content to append' }
          },
          required: ['path', 'content']
        }
      },
      {
        name: 'create_directory',
        description: 'Creates a new directory (and any parent directories). Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path of the directory to create' }
          },
          required: ['path']
        }
      },
      {
        name: 'delete_file',
        description: 'Deletes a single file. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file to delete' }
          },
          required: ['path']
        }
      },
      {
        name: 'delete_directory',
        description: 'Deletes a directory and ALL of its contents recursively. This is destructive. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the directory to delete' }
          },
          required: ['path']
        }
      },
      {
        name: 'move_file',
        description: 'Moves or renames a file or directory. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            sourcePath: { type: Type.STRING, description: 'Absolute path to the source' },
            destinationPath: { type: Type.STRING, description: 'Absolute path to the destination' }
          },
          required: ['sourcePath', 'destinationPath']
        }
      },
      {
        name: 'copy_file',
        description: 'Copies a file to a new location. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            sourcePath: { type: Type.STRING, description: 'Absolute path to the source file' },
            destinationPath: { type: Type.STRING, description: 'Absolute path to the destination file' }
          },
          required: ['sourcePath', 'destinationPath']
        }
      },

      // === Terminal ===
      {
        name: 'execute_terminal',
        description: 'Executes a shell command in the terminal (PowerShell on Windows). Requires user approval. Returns stdout and stderr.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            command: { type: Type.STRING, description: 'The shell command to execute' },
            cwd: { type: Type.STRING, description: 'Optional working directory for the command. Defaults to user home.' }
          },
          required: ['command']
        }
      },

      // === System ===
      {
        name: 'get_system_info',
        description: 'Gets system information: OS, platform, architecture, CPU, memory, home directory, username.',
        parameters: {
          type: Type.OBJECT,
          properties: {}
        }
      },
      {
        name: 'get_disk_usage',
        description: 'Gets disk space usage for the system drives.',
        parameters: {
          type: Type.OBJECT,
          properties: {}
        }
      },
      {
        name: 'get_running_processes',
        description: 'Lists currently running processes with their PID, name, and memory usage.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            filter: { type: Type.STRING, description: 'Optional filter to search for specific process names' }
          }
        }
      },
      {
        name: 'kill_process',
        description: 'Terminates a running process by its PID. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            pid: { type: Type.NUMBER, description: 'Process ID to kill' }
          },
          required: ['pid']
        }
      },
      {
        name: 'get_environment_variable',
        description: 'Reads the value of an environment variable.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING, description: 'Name of the environment variable' }
          },
          required: ['name']
        }
      },
      {
        name: 'open_url',
        description: 'Opens a URL in the user\'s default web browser. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            url: { type: Type.STRING, description: 'The URL to open' }
          },
          required: ['url']
        }
      }
    ]
  }
]

// ─── Security: Tiered Approval ────────────────────────────────────────────────

// Tools that are read-only and safe — no approval needed
const SAFE_TOOLS = new Set([
  'read_file',
  'list_directory',
  'get_file_info',
  'search_files',
  'search_in_files',
  'get_system_info',
  'get_disk_usage',
  'get_running_processes',
  'get_environment_variable'
])

// Request approval via IPC (Wait for human-in-the-loop)
function requestApproval(event: IpcMainEvent, toolName: string, args: any): Promise<boolean> {
  return new Promise((resolve) => {
    const handler = (_e: any, approved: boolean) => {
      resolve(approved)
    }
    ipcMain.once('system:grant-approval', handler)
    event.sender.send('system:request-approval', { tool: toolName, args })
  })
}

// Check if a tool needs approval, and if so, request it
async function checkApproval(event: IpcMainEvent, toolName: string, args: any): Promise<boolean> {
  if (SAFE_TOOLS.has(toolName)) {
    return true // Read-only tools don't need approval
  }
  return requestApproval(event, toolName, args)
}

// ─── Tool Executor ────────────────────────────────────────────────────────────

async function executeTool(event: IpcMainEvent, call: any): Promise<any> {
  const name: string = call.name
  const args = call.args || {}

  // Check approval for destructive tools
  const approved = await checkApproval(event, name, args)
  if (!approved) {
    return { error: `User denied permission for: ${name}` }
  }

  try {
    switch (name) {
      // === File System: Read ===
      case 'read_file': {
        const content = await fs.readFile(args.path, 'utf-8')
        return { content }
      }
      case 'list_directory': {
        const entries = await fs.readdir(args.path, { withFileTypes: true })
        const items = entries.map(e => ({
          name: e.name,
          type: e.isDirectory() ? 'directory' : 'file'
        }))
        return { items, count: items.length }
      }
      case 'get_file_info': {
        const stat = await fs.stat(args.path)
        return {
          path: args.path,
          isFile: stat.isFile(),
          isDirectory: stat.isDirectory(),
          sizeBytes: stat.size,
          sizeHuman: formatBytes(stat.size),
          created: stat.birthtime.toISOString(),
          modified: stat.mtime.toISOString()
        }
      }
      case 'search_files': {
        const maxResults = args.maxResults || 50
        const results: string[] = []
        await walkDir(args.directory, args.pattern, results, maxResults)
        return { matches: results, count: results.length, truncated: results.length >= maxResults }
      }
      case 'search_in_files': {
        const maxResults = args.maxResults || 30
        const filePattern = args.filePattern || '*'
        const matches = await grepFiles(args.directory, args.query, filePattern, maxResults)
        return { matches, count: matches.length, truncated: matches.length >= maxResults }
      }

      // === File System: Write ===
      case 'write_file': {
        // Ensure parent directory exists
        await fs.mkdir(path.dirname(args.path), { recursive: true })
        await fs.writeFile(args.path, args.content, 'utf-8')
        return { success: true, path: args.path }
      }
      case 'append_to_file': {
        await fs.appendFile(args.path, args.content, 'utf-8')
        return { success: true, path: args.path }
      }
      case 'create_directory': {
        await fs.mkdir(args.path, { recursive: true })
        return { success: true, path: args.path }
      }
      case 'delete_file': {
        await fs.unlink(args.path)
        return { success: true }
      }
      case 'delete_directory': {
        await fs.rm(args.path, { recursive: true, force: true })
        return { success: true }
      }
      case 'move_file': {
        await fs.rename(args.sourcePath, args.destinationPath)
        return { success: true }
      }
      case 'copy_file': {
        await fs.copyFile(args.sourcePath, args.destinationPath)
        return { success: true }
      }

      // === Terminal ===
      case 'execute_terminal': {
        const cwd = args.cwd || os.homedir()
        const { stdout, stderr } = await execAsync(args.command, { cwd, timeout: 30000 })
        return { stdout: stdout.trim(), stderr: stderr.trim() }
      }

      // === System ===
      case 'get_system_info': {
        const cpus = os.cpus()
        const totalMem = os.totalmem()
        const freeMem = os.freemem()
        return {
          platform: os.platform(),
          release: os.release(),
          arch: os.arch(),
          hostname: os.hostname(),
          username: os.userInfo().username,
          homedir: os.homedir(),
          cpuModel: cpus[0]?.model || 'Unknown',
          cpuCores: cpus.length,
          totalMemory: formatBytes(totalMem),
          freeMemory: formatBytes(freeMem),
          usedMemoryPercent: Math.round(((totalMem - freeMem) / totalMem) * 100) + '%'
        }
      }
      case 'get_disk_usage': {
        const stats = await fs.statfs(os.homedir())
        const freeSpace = stats.bfree * stats.bsize
        const totalSpace = stats.blocks * stats.bsize
        return {
          path: os.homedir(),
          freeSpace: formatBytes(freeSpace),
          totalSpace: formatBytes(totalSpace),
          usedSpacePercent: Math.round(((totalSpace - freeSpace) / totalSpace) * 100) + '%'
        }
      }
      case 'get_running_processes': {
        if (os.platform() === 'win32') {
          const filter = args.filter
            ? `| findstr /i "${args.filter}"`
            : ''
          const { stdout } = await execAsync(
            `tasklist /fo csv /nh ${filter}`,
            { timeout: 10000 }
          )
          const lines = stdout.trim().split('\n').slice(0, 50)
          return { processes: lines, count: lines.length }
        } else {
          const filter = args.filter
            ? `| grep -i "${args.filter}"`
            : '| head -50'
          const { stdout } = await execAsync(`ps aux ${filter}`, { timeout: 10000 })
          return { processes: stdout.trim().split('\n'), count: stdout.trim().split('\n').length }
        }
      }
      case 'kill_process': {
        if (os.platform() === 'win32') {
          await execAsync(`taskkill /PID ${args.pid} /F`, { timeout: 10000 })
        } else {
          await execAsync(`kill -9 ${args.pid}`, { timeout: 10000 })
        }
        return { success: true, pid: args.pid }
      }
      case 'get_environment_variable': {
        const value = process.env[args.name]
        return { name: args.name, value: value || null, exists: value !== undefined }
      }
      case 'open_url': {
        await shell.openExternal(args.url)
        return { success: true, url: args.url }
      }

      default:
        return { error: `Unknown tool: ${name}` }
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

// ─── Utility Helpers ──────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

// Recursive file search by name pattern
async function walkDir(dir: string, pattern: string, results: string[], maxResults: number): Promise<void> {
  if (results.length >= maxResults) return
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    for (const entry of entries) {
      if (results.length >= maxResults) return
      const fullPath = path.join(dir, entry.name)
      // Skip node_modules, .git, etc.
      if (entry.isDirectory() && !['node_modules', '.git', 'dist', 'out', '.next'].includes(entry.name)) {
        await walkDir(fullPath, pattern, results, maxResults)
      } else if (entry.isFile() && matchGlob(entry.name, pattern)) {
        results.push(fullPath)
      }
    }
  } catch {
    // Skip directories we can't read
  }
}

// Simple glob matching (supports * wildcard)
function matchGlob(filename: string, pattern: string): boolean {
  const regex = new RegExp('^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$', 'i')
  return regex.test(filename)
}

// Grep-like search inside files
async function grepFiles(dir: string, query: string, filePattern: string, maxResults: number): Promise<any[]> {
  const matches: any[] = []
  const filePaths: string[] = []
  await walkDir(dir, filePattern, filePaths, 200) // Find files first

  for (const filePath of filePaths) {
    if (matches.length >= maxResults) break
    try {
      const content = await fs.readFile(filePath, 'utf-8')
      const lines = content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (matches.length >= maxResults) break
        if (lines[i].toLowerCase().includes(query.toLowerCase())) {
          matches.push({
            file: filePath,
            line: i + 1,
            content: lines[i].trim().substring(0, 200)
          })
        }
      }
    } catch {
      // Skip files we can't read (binary, permission issues)
    }
  }
  return matches
}

// ─── Error Handling ───────────────────────────────────────────────────────────

function cleanErrorMessage(error: any): string {
  if (error && error.message) {
    let msg = error.message
    try {
      const parsed = JSON.parse(error.message)
      if (parsed.error && parsed.error.message) {
        msg = parsed.error.message
      }
    } catch {
      // not JSON — check if it's the "got status: UNAVAILABLE" format
      const match = msg.match(/"message":"([^"]+)"/)
      if (match) msg = match[1]
    }
    if (msg.includes('429') || msg.includes('quota') || msg.includes('RESOURCE_EXHAUSTED')) {
      return 'Rate limit reached. The free tier has strict request limits. Please wait about a minute and try again.'
    }
    if (msg.includes('503') || msg.includes('high demand') || msg.includes('UNAVAILABLE')) {
      return 'The AI model is temporarily unavailable due to high demand. Please try again in a few moments.'
    }
    return msg
  }
  return String(error)
}

function isRetryableError(error: any): boolean {
  const status = error?.status
  if (status === 429 || status === 503) return true
  // Also catch errors thrown during stream iteration (they embed status in message)
  const msg = error?.message || ''
  return msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
}

// ─── Chat Session Management ──────────────────────────────────────────────────

const HISTORY_DIR = path.resolve(os.homedir(), '.agent-nolan', 'history')

interface ChatSession {
  id: string
  title: string
  createdAt: string
  chat: any // The GenAI chat instance (keeps full conversation context)
}

let activeSession: ChatSession | null = null

// Ensure history directory exists
async function ensureHistoryDir(): Promise<void> {
  await fs.mkdir(HISTORY_DIR, { recursive: true })
}

// Save message to history file
async function saveMessageToHistory(sessionId: string, role: string, content: string): Promise<void> {
  await ensureHistoryDir()
  const filePath = path.join(HISTORY_DIR, `${sessionId}.json`)
  let history: any = { id: sessionId, title: '', messages: [], createdAt: '' }
  try {
    const raw = await fs.readFile(filePath, 'utf-8')
    history = JSON.parse(raw)
  } catch {
    // File doesn't exist yet
  }
  history.messages.push({ role, content, timestamp: new Date().toISOString() })
  await fs.writeFile(filePath, JSON.stringify(history, null, 2), 'utf-8')
}

// Save session metadata (title, creation date)
async function saveSessionMeta(session: ChatSession): Promise<void> {
  await ensureHistoryDir()
  const filePath = path.join(HISTORY_DIR, `${session.id}.json`)
  let history: any = { id: session.id, title: session.title, messages: [], createdAt: session.createdAt }
  try {
    const raw = await fs.readFile(filePath, 'utf-8')
    history = JSON.parse(raw)
    history.title = session.title
    history.createdAt = session.createdAt
  } catch {
    // New file
  }
  await fs.writeFile(filePath, JSON.stringify(history, null, 2), 'utf-8')
}

// Create a new chat session
function createNewSession(): ChatSession {
  const id = `chat-${Date.now()}`
  const chat = ai.chats.create({
    model: 'gemini-2.5-flash-lite',
    config: {
      tools,
      systemInstruction: SYSTEM_PROMPT
    }
  })
  const session: ChatSession = {
    id,
    title: 'New Chat',
    createdAt: new Date().toISOString(),
    chat
  }
  return session
}

// ─── IPC Handlers for Chat History ────────────────────────────────────────────

export function registerChatHandlers(): void {
  // Create new chat session
  ipcMain.handle('chat:new-session', async () => {
    activeSession = createNewSession()
    await saveSessionMeta(activeSession)
    return { id: activeSession.id, title: activeSession.title, createdAt: activeSession.createdAt }
  })

  // List all saved chat sessions
  ipcMain.handle('chat:list-sessions', async () => {
    await ensureHistoryDir()
    try {
      const files = await fs.readdir(HISTORY_DIR)
      const sessions: any[] = []
      for (const file of files) {
        if (!file.endsWith('.json')) continue
        try {
          const raw = await fs.readFile(path.join(HISTORY_DIR, file), 'utf-8')
          const data = JSON.parse(raw)
          sessions.push({
            id: data.id,
            title: data.title || 'Untitled',
            createdAt: data.createdAt,
            messageCount: data.messages?.length || 0
          })
        } catch {
          // Skip corrupt files
        }
      }
      // Sort by most recent first
      sessions.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      return sessions
    } catch {
      return []
    }
  })

  // Load a specific chat session's messages
  ipcMain.handle('chat:load-session', async (_event, sessionId: string) => {
    await ensureHistoryDir()
    const filePath = path.join(HISTORY_DIR, `${sessionId}.json`)
    try {
      const raw = await fs.readFile(filePath, 'utf-8')
      const data = JSON.parse(raw)

      // Create a new chat instance (we can't restore the GenAI chat state,
      // but we show the old messages in the UI)
      activeSession = createNewSession()
      activeSession.id = sessionId
      activeSession.title = data.title
      activeSession.createdAt = data.createdAt

      return { messages: data.messages || [], title: data.title }
    } catch {
      return { messages: [], title: 'Untitled' }
    }
  })

  // Delete a chat session
  ipcMain.handle('chat:delete-session', async (_event, sessionId: string) => {
    await ensureHistoryDir()
    try {
      await fs.unlink(path.join(HISTORY_DIR, `${sessionId}.json`))
      if (activeSession?.id === sessionId) {
        activeSession = null
      }
      return { success: true }
    } catch {
      return { success: false }
    }
  })
}

// ─── Main Agent Handler ──────────────────────────────────────────────────────

export async function handleAgentMessage(event: IpcMainEvent, message: string) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      event.sender.send('agent:stream-token', '**System Error:** `GEMINI_API_KEY` is not set. Please add it to your `.env` file.')
      event.sender.send('agent:stream-done', null)
      return
    }

    // Ensure we have an active session (create one if needed)
    if (!activeSession) {
      activeSession = createNewSession()
      await saveSessionMeta(activeSession)
    }

    const chat = activeSession.chat

    // Auto-generate title from first user message
    if (activeSession.title === 'New Chat') {
      activeSession.title = message.length > 50 ? message.substring(0, 50) + '...' : message
      await saveSessionMeta(activeSession)
      // Notify the renderer of the new title
      event.sender.send('chat:session-updated', {
        id: activeSession.id,
        title: activeSession.title
      })
    }

    // Save user message to history
    await saveMessageToHistory(activeSession.id, 'user', message)

    // Helper: call an API function with automatic retry on 429/503
    const callWithRetry = async (apiCall: () => Promise<any>, retries = 3): Promise<any> => {
      for (let i = 0; i < retries; i++) {
        try {
          return await apiCall()
        } catch (error: any) {
          if (isRetryableError(error) && i < retries - 1) {
            const reason = (error.status === 503 || error.message?.includes('503'))
              ? 'Model busy' : 'Rate limit hit'
            event.sender.send('agent:stream-token', `\n⏳ *${reason}, retrying in 10s...*\n`)
            await new Promise(r => setTimeout(r, 10000))
            continue
          }
          throw error
        }
      }
    }

    // Helper: consume a stream, collecting text and function calls
    const consumeStream = async (stream: any): Promise<{ text: string; functionCalls: any[] }> => {
      let text = ''
      const functionCalls: any[] = []

      try {
        for await (const chunk of stream) {
          if (chunk.functionCalls && chunk.functionCalls.length > 0) {
            functionCalls.push(...chunk.functionCalls)
          } else if (chunk.text) {
            text += chunk.text
            event.sender.send('agent:stream-token', chunk.text)
          }
        }
      } catch (error: any) {
        if (isRetryableError(error)) {
          throw error
        }
        throw error
      }

      return { text, functionCalls }
    }

    // ─── Multi-Turn Agentic Loop ────────────────────────────────────────
    const MAX_TOOL_TURNS = 10
    let currentMessage: any = { message }
    let fullAgentResponse = ''
    
    for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
      const stream = await callWithRetry(() => chat.sendMessageStream(currentMessage))
      const { text, functionCalls } = await consumeStream(stream)
      fullAgentResponse += text

      if (functionCalls.length === 0) {
        break
      }

      const functionResponses: any[] = []

      for (const call of functionCalls) {
        event.sender.send('agent:tool-activity', {
          tool: call.name,
          args: call.args,
          status: 'running'
        })

        const result = await executeTool(event, call)

        event.sender.send('agent:tool-activity', {
          tool: call.name,
          args: call.args,
          status: result.error ? 'error' : 'done',
          result: result.error || undefined
        })

        functionResponses.push({
          functionResponse: {
            name: call.name,
            response: result
          }
        })
      }

      currentMessage = { message: functionResponses }
    }

    // Save agent response to history
    if (fullAgentResponse.trim()) {
      await saveMessageToHistory(activeSession.id, 'agent', fullAgentResponse)
    }

  } catch (error: any) {
    console.error('Agent generation error:', error)
    const friendlyMsg = cleanErrorMessage(error)
    event.sender.send('agent:stream-token', `\n\n> ⚠️ **Error:** ${friendlyMsg}`)
  } finally {
    event.sender.send('agent:stream-done', null)
  }
}

