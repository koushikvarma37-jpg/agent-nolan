import * as path from 'path'
import dotenv from 'dotenv'
import { GoogleGenAI, Type } from '@google/genai'
import { exec } from 'child_process'
import { promisify } from 'util'
import * as fs from 'fs/promises'

dotenv.config({ path: path.resolve(__dirname, '.env') })

const execAsync = promisify(exec)

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })

// Tool Definitions
const tools: any[] = [
  {
    functionDeclarations: [
      {
        name: 'execute_terminal',
        description: 'Executes a command in the terminal. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            command: { type: Type.STRING, description: 'The terminal command to execute' }
          },
          required: ['command']
        }
      },
      {
        name: 'read_file',
        description: 'Reads the content of a file.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file' }
          },
          required: ['path']
        }
      },
      {
        name: 'write_file',
        description: 'Writes content to a file. Requires user approval.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the file' },
            content: { type: Type.STRING, description: 'The content to write' }
          },
          required: ['path', 'content']
        }
      },
      {
        name: 'list_directory',
        description: 'Lists the contents of a directory.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            path: { type: Type.STRING, description: 'Absolute path to the directory' }
          },
          required: ['path']
        }
      }
    ]
  }
]

// Mock approval
function requestApproval(event: any, toolName: string, args: any): Promise<boolean> {
  return Promise.resolve(true)
}

// Tool Executor
async function executeTool(event: any, call: any): Promise<any> {
  const name = call.name
  const args = call.args

  if (name === 'execute_terminal') {
    const approved = await requestApproval(event, name, args)
    if (!approved) return { error: 'User denied execution.' }
    try {
      const { stdout, stderr } = await execAsync(args.command)
      return { stdout, stderr }
    } catch (e: any) {
      return { error: e.message }
    }
  }

  if (name === 'write_file') {
    const approved = await requestApproval(event, name, args)
    if (!approved) return { error: 'User denied file write.' }
    try {
      await fs.writeFile(args.path, args.content, 'utf-8')
      return { success: true }
    } catch (e: any) {
      return { error: e.message }
    }
  }

  if (name === 'read_file') {
    try {
      const content = await fs.readFile(args.path, 'utf-8')
      return { content }
    } catch (e: any) {
      return { error: e.message }
    }
  }

  if (name === 'list_directory') {
    try {
      const items = await fs.readdir(args.path)
      return { items }
    } catch (e: any) {
      return { error: e.message }
    }
  }

  return { error: `Unknown tool: ${name}` }
}

function cleanErrorMessage(error: any): string {
  if (error && error.message) {
    try {
      const parsed = JSON.parse(error.message)
      if (parsed.error && parsed.error.message) {
        return parsed.error.message
      }
    } catch {
      // not JSON
    }
    return error.message
  }
  return String(error)
}

export async function handleAgentMessage(event: any, message: string) {
  try {
    const chat = ai.chats.create({
      model: 'gemini-2.5-flash-lite',
      config: { tools }
    })

    const responseStream = await chat.sendMessageStream({ 
      message: 'What is my laptop OS and architecture?' 
    })

    let callToExecute: any = null

    for await (const chunk of responseStream) {
      if (chunk.text) {
        event.sender.send('agent:stream-token', chunk.text)
      }
      if (chunk.functionCalls && chunk.functionCalls.length > 0) {
        callToExecute = chunk.functionCalls[0]
      }
    }

    if (callToExecute) {
      event.sender.send('agent:stream-token', `\n\n[Agent requested tool: ${callToExecute.name}]...`)
      
      const result = await executeTool(event, callToExecute)
      
      event.sender.send('agent:stream-token', `\n[Tool execution finished. Processing result...]`)
      const followUpStream = await chat.sendMessageStream({
        message: [{
          functionResponse: {
            name: callToExecute.name,
            response: result
          }
        }]
      })
      
      for await (const chunk of followUpStream) {
        if (chunk.text) {
          event.sender.send('agent:stream-token', chunk.text)
        }
      }
    }

  } catch (error: any) {
    console.error('Agent generation error:', error)
    const friendlyMsg = cleanErrorMessage(error)
    event.sender.send('agent:stream-token', `\n[System Error: ${friendlyMsg}]`)
  }
}

const mockEvent = {
  sender: {
    send: (channel: string, msg: any) => console.log(`[IPC SEND] ${channel}:`, typeof msg === 'object' ? JSON.stringify(msg) : msg)
  }
};

handleAgentMessage(mockEvent, "List the files in the src directory.").then(() => console.log('Done')).catch(e => console.error(e));
