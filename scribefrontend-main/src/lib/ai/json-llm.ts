import { GoogleGenerativeAI } from '@google/generative-ai'
import { getGeminiApiKey } from '@/lib/ai/gemini-stt'

function parseJsonContent(content: string): unknown {
  const trimmed = content.trim().replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim()
  return JSON.parse(trimmed) as unknown
}

async function completeJsonWithGroq(system: string, user: string): Promise<unknown> {
  const key = process.env.GROQ_API_KEY?.trim()
  if (!key) throw new Error('GROQ_API_KEY is not set')

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL?.trim() || 'llama-3.1-8b-instant',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  })

  if (!res.ok) {
    throw new Error(`Groq request failed (${res.status})`)
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = json.choices?.[0]?.message?.content
  if (!content) throw new Error('Empty Groq response')
  return parseJsonContent(content)
}

async function completeJsonWithGemini(system: string, user: string): Promise<unknown> {
  const key = getGeminiApiKey()
  if (!key) throw new Error('No JSON LLM key configured (GROQ_API_KEY or GEMINI_API_KEY)')

  const genAI = new GoogleGenerativeAI(key)
  const candidateModels = [
    process.env.GEMINI_JSON_MODEL?.trim(),
    'gemini-3.7-flash',
    'gemini-flash-lite-latest',
    'gemini-3.5-flash',
    'gemini-3.6-flash',
  ].filter((m, i, arr): m is string => !!m && arr.indexOf(m) === i)

  let lastError: Error | null = null
  for (const modelName of candidateModels) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      })
      const result = await model.generateContent(`${system}\n\n${user}\n\nRespond with valid JSON only.`)
      const text = result.response.text()
      if (!text?.trim()) continue
      return parseJsonContent(text)
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }

  throw lastError ?? new Error('Gemini JSON completion failed across models')
}

export async function completeJson(system: string, user: string): Promise<unknown> {
  if (process.env.GROQ_API_KEY?.trim()) {
    return completeJsonWithGroq(system, user)
  }
  return completeJsonWithGemini(system, user)
}
