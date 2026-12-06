const OCR_PROMPT = `Extract all visible text and structured accounting data from this document.
Return JSON containing the vendor or merchant, date, reference number, line items, subtotal, tax, total, currency, and payment method when visible.
Use null for unreadable or missing values. Do not invent information.
For a bank statement, return bank, account_number, opening_balance, closing_balance and transactions: every row in order with date, description, debit, credit and balance exactly as printed. Never skip or merge rows.`

type OcrResult = {
  text: string
  model: string
  usage?: unknown
}

const PDF_FALLBACK_ENGINE = 'mistral-ocr'

function readable(text: string) {
  return text.replace(/[\s{}\[\]":,]|null/g, '').length >= 40
}

// Reads images and PDFs with a vision model on OpenRouter (default Qwen3-VL 30B).
// PDFs go through OpenRouter's file parser; a scanned PDF that the cheaper parser cannot read is retried with OCR.
async function runOpenRouter(fileBase64: string, mimeType: string, apiKey: string, pdfEngine?: string): Promise<OcrResult> {
  const model = process.env.OCR_MODEL || 'qwen/qwen3-vl-30b-a3b-instruct'
  const isPdf = mimeType === 'application/pdf'
  const engine = pdfEngine || process.env.OPENROUTER_PDF_ENGINE || 'cloudflare-ai'
  const filePart = isPdf
    ? { type: 'file', file: { filename: 'document.pdf', file_data: `data:application/pdf;base64,${fileBase64}` } }
    : { type: 'image_url', image_url: { url: `data:${mimeType};base64,${fileBase64}` } }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 50_000)
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 4000,
        messages: [
          { role: 'system', content: OCR_PROMPT },
          { role: 'user', content: [filePart, { type: 'text', text: 'Extract this document as structured JSON.' }] },
        ],
        ...(isPdf ? { plugins: [{ id: 'file-parser', pdf: { engine } }] } : {}),
      }),
    })
    if (!response.ok) {
      const details = await response.text()
      console.error('OpenRouter OCR error:', response.status, details)
      throw new Error(`OCR was rejected by the AI provider (${response.status}). Check OPENROUTER_API_KEY and OCR_MODEL.`)
    }
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }>, usage?: unknown, model?: string }
    const text = data.choices?.[0]?.message?.content?.trim() || ''
    if (isPdf && !readable(text) && engine !== PDF_FALLBACK_ENGINE) return runOpenRouter(fileBase64, mimeType, apiKey, PDF_FALLBACK_ENGINE)
    if (!text) throw new Error('OCR returned an empty response.')
    return { text, model: data.model || model, usage: data.usage }
  } finally {
    clearTimeout(timeout)
  }
}

async function runLmStudio(imageBase64: string, mimeType: string): Promise<OcrResult> {
  const endpoint = process.env.LM_STUDIO_URL?.replace(/\/$/, '')
  if (!endpoint) throw new Error('OCR is not configured. Add OPENROUTER_API_KEY (or LM_STUDIO_URL for local images) in Vercel.')
  const model = process.env.LM_STUDIO_OCR_MODEL || 'llava-llama-3'
  const base = endpoint.endsWith('/v1') ? endpoint : `${endpoint}/v1`
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: OCR_PROMPT },
        { role: 'user', content: [
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
          { type: 'text', text: 'Extract this document as structured JSON.' },
        ] },
      ],
      temperature: 0.1,
      max_tokens: 4000,
    }),
  })
  if (!response.ok) {
    const details = await response.text()
    console.error('LM Studio OCR error:', response.status, details)
    throw new Error(`LM Studio OCR rejected the request (${response.status}).`)
  }
  const data = await response.json() as {
    choices?: Array<{ message?: { content?: string } }>
    usage?: unknown
  }
  const text = data.choices?.[0]?.message?.content?.trim() || ''
  if (!text) throw new Error('LM Studio OCR returned an empty response.')
  return { text, model, usage: data.usage }
}

export async function runDocumentOcr(imageBase64: string, mimeType: string): Promise<OcrResult> {
  const supportedImage = /^image\/(jpeg|png|webp)$/i.test(mimeType)
  const supportedPdf = mimeType === 'application/pdf'
  if (!supportedImage && !supportedPdf) throw new Error('OCR accepts PDF, JPEG, PNG, or WebP documents.')
  if (process.env.OPENROUTER_API_KEY) {
    return runOpenRouter(imageBase64, mimeType, process.env.OPENROUTER_API_KEY)
  }
  if (supportedPdf) throw new Error('PDF OCR requires OPENROUTER_API_KEY in this deployment.')
  return runLmStudio(imageBase64, mimeType)
}
