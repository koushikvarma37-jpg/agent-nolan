require('dotenv').config({ path: '.env' })
const { GoogleGenAI, Type } = require('@google/genai')

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })

async function run() {
  const chat = ai.chats.create({
    model: 'gemini-2.5-flash-lite',
    config: {
      tools: [{
        functionDeclarations: [
          {
            name: 'get_system_info',
            description: 'Get info about the system',
            parameters: { type: Type.OBJECT, properties: {} }
          }
        ]
      }]
    }
  })

  console.log('Sending message...')
  try {
    const stream = await chat.sendMessageStream({ message: 'tell me about my laptop' })
    let functionCalls = []
    
    for await (const chunk of stream) {
      if (chunk.functionCalls && chunk.functionCalls.length > 0) {
        functionCalls.push(...chunk.functionCalls)
      }
    }
    
    console.log('Function calls:', functionCalls)
    
    const functionResponses = functionCalls.map(call => ({
      functionResponse: {
        name: call.name,
        ...(call.id ? { id: call.id } : {}),
        response: { result: 'It is a fast laptop' }
      }
    }))
    
    console.log('Sending function response...')
    
    // Pass as parts array
    const stream2 = await chat.sendMessageStream({ message: functionResponses })
    
    let text = ''
    for await (const chunk of stream2) {
      if (chunk.text) text += chunk.text
    }
    console.log('Final text:', text)
    
  } catch (err) {
    console.error('Error:', err)
  }
}

run()
