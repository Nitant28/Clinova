const fs = require('fs')
const path = require('path')

const root = 'C:/Users/Shubh/.cursor/projects/c-Users-Shubh-Downloads-MediKiosk/agent-transcripts'

function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, acc)
    else if (entry.name.endsWith('.jsonl')) acc.push(full)
  }
  return acc
}

function norm(p) {
  return String(p || '').replace(/\\/g, '/').toLowerCase()
}

const events = []
for (const file of walk(root)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\n/).filter(Boolean)) {
    let json
    try { json = JSON.parse(line) } catch { continue }
    const content = json.message && json.message.content
    if (!Array.isArray(content)) continue
    for (const item of content) {
      if (item.type !== 'tool_use' || !item.input || !item.input.path) continue
      const np = norm(item.input.path)
      if (item.name === 'Write' && typeof item.input.contents === 'string' && item.input.contents.trim().length > 20) {
        events.push({ kind: 'write', np, contents: item.input.contents })
      }
      if (item.name === 'StrReplace' && typeof item.input.old_string === 'string' && typeof item.input.new_string === 'string') {
        events.push({
          kind: 'replace',
          np,
          old: item.input.old_string,
          neu: item.input.new_string,
          all: !!item.input.replace_all,
        })
      }
    }
  }
}

function rel(np) {
  const marker = '/scribefrontend-main/'
  const i = np.indexOf(marker)
  return i < 0 ? null : np.slice(i + marker.length)
}

const empty = []
function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'scripts') continue
      scan(full)
    } else if (/\.(ts|tsx|json)$/.test(entry.name) && fs.statSync(full).size < 5) {
      empty.push(full)
    }
  }
}
scan(path.join(process.cwd(), 'src'))
const tsconfig = path.join(process.cwd(), 'tsconfig.json')
if (fs.existsSync(tsconfig) && fs.statSync(tsconfig).size < 5) empty.push(tsconfig)

const byFile = new Map()
for (const ev of events) {
  const r = rel(ev.np)
  if (!r) continue
  if (!byFile.has(r)) byFile.set(r, [])
  byFile.get(r).push(ev)
}

for (const abs of empty) {
  const r = norm(abs).includes('/scribefrontend-main/')
    ? norm(abs).split('/scribefrontend-main/')[1]
    : path.basename(abs) === 'tsconfig.json' ? 'tsconfig.json' : null
  if (!r) continue
  const evs = byFile.get(r) || []
  const lastWriteIdx = evs.reduce((acc, ev, i) => (ev.kind === 'write' ? i : acc), -1)
  if (lastWriteIdx < 0) {
    console.log('NOWRITE', r)
    continue
  }
  let text = evs[lastWriteIdx].contents
  let applied = 0
  let failed = 0
  for (const ev of evs.slice(lastWriteIdx + 1)) {
    if (ev.kind !== 'replace') continue
    if (!text.includes(ev.old)) { failed++; continue }
    if (ev.all) text = text.split(ev.old).join(ev.neu)
    else {
      const i = text.indexOf(ev.old)
      text = text.slice(0, i) + ev.neu + text.slice(i + ev.old.length)
    }
    applied++
  }
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, text)
  console.log('OK', r, 'bytes=' + text.length, '+' + applied, '~' + failed)
}
