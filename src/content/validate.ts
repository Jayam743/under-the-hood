import type { Concept } from './types.ts'

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')

/** Validates parsed content. Returns a list of error strings (empty when valid). */
export function validateContent(tracks: unknown[], concepts: unknown[]): string[] {
  const errors: string[] = []
  const err = (where: string, msg: string) => {
    errors.push(`${where}: ${msg}`)
  }

  const trackIds = new Set<string>()
  const conceptIds = new Set<string>()
  const questionIds = new Set<string>()
  const validConcepts: Concept[] = []

  for (const t of tracks) {
    if (!isObj(t) || !isStr(t.id) || !isStr(t.title) || !isStrArr(t.concepts)) {
      err('track', `malformed track ${JSON.stringify(t)?.slice(0, 80)}`)
      continue
    }
    if (trackIds.has(t.id)) err(`track ${t.id}`, 'duplicate id')
    trackIds.add(t.id)
  }

  for (const c of concepts) {
    if (!isObj(c) || !isStr(c.id)) {
      err('concept', 'missing id')
      continue
    }
    const w = `concept ${c.id}`
    if (conceptIds.has(c.id)) err(w, 'duplicate id')
    conceptIds.add(c.id)
    if (!isStr(c.title)) err(w, 'missing title')
    if (!isStr(c.track)) err(w, 'missing track')
    else if (!trackIds.has(c.track)) err(w, `unknown track "${c.track}"`)
    if (!isStrArr(c.prereqs)) err(w, 'prereqs must be string[]')
    if (!isStr(c.summary)) err(w, 'missing summary')
    if (c.uncertain !== undefined && !isStrArr(c.uncertain)) err(w, 'uncertain must be string[]')

    if (!Array.isArray(c.sources) || c.sources.length < 1) {
      err(w, 'sources required (min 1)')
    } else {
      for (const s of c.sources) {
        if (!isObj(s) || !isStr(s.title) || !isStr(s.url)) err(w, 'source needs title and url')
        else if (!/^https?:\/\//i.test(s.url)) err(w, `source url must be http(s): "${s.url}"`)
      }
    }

    const kpIds = new Set<string>()
    if (!Array.isArray(c.keyPoints)) err(w, 'keyPoints must be an array')
    else {
      for (const k of c.keyPoints) {
        if (!isObj(k) || !isStr(k.id) || !isStr(k.text) || !isStrArr(k.synonyms)) {
          err(w, 'malformed keyPoint (id, text, synonyms[])')
          continue
        }
        if (kpIds.has(k.id)) err(w, `duplicate keyPoint id "${k.id}"`)
        kpIds.add(k.id)
      }
    }

    const checkKps = (where: string, ids: unknown) => {
      if (!isStrArr(ids) || ids.length === 0) {
        err(where, 'keyPointIds must be a non-empty string[]')
        return
      }
      for (const id of ids) if (!kpIds.has(id)) err(where, `unknown keyPointId "${id}"`)
    }

    // A concept with no questions can never be passed, so anything that needs it would stay locked forever.
    if (!Array.isArray(c.questions) || c.questions.length === 0) err(w, 'questions must be a non-empty array')
    else {
      for (const q of c.questions as unknown[]) {
        if (!isObj(q) || !isStr(q.id)) {
          err(w, 'question missing id')
          continue
        }
        const qw = `${w} question ${q.id}`
        if (questionIds.has(q.id)) err(qw, 'duplicate id')
        questionIds.add(q.id)
        if (!isStr(q.prompt)) err(qw, 'missing prompt')
        switch (q.type) {
          case 'mcq':
            if (!isStrArr(q.choices) || q.choices.length < 2) err(qw, 'choices needs at least 2 strings')
            else if (new Set(q.choices).size !== q.choices.length) err(qw, 'choices must be unique')
            else if (
              typeof q.answerIndex !== 'number' ||
              !Number.isInteger(q.answerIndex) ||
              q.answerIndex < 0 ||
              q.answerIndex >= q.choices.length
            )
              err(qw, 'answerIndex out of range')
            if (!isStr(q.explanation)) err(qw, 'missing explanation')
            break
          case 'order':
            if (!isStrArr(q.steps) || q.steps.length < 2) err(qw, 'steps needs at least 2 strings')
            // The UI keys and grades steps by text, so duplicates break both.
            else if (new Set(q.steps).size !== q.steps.length) err(qw, 'steps must be unique')
            break
          case 'teachback':
            checkKps(qw, q.keyPointIds)
            break
          case 'followup':
            if (!Array.isArray(q.chain) || q.chain.length === 0) err(qw, 'chain must be non-empty')
            else
              (q.chain as unknown[]).forEach((s, i) => {
                if (!isObj(s) || !isStr(s.prompt)) err(`${qw} chain[${i}]`, 'missing prompt')
                else checkKps(`${qw} chain[${i}]`, s.keyPointIds)
              })
            break
          case 'code':
            for (const f of ['code', 'language', 'answer', 'explanation'])
              if (!isStr(q[f])) err(qw, `missing ${f}`)
            break
          default:
            err(qw, `unknown type "${String(q.type)}"`)
        }
      }
    }
    validConcepts.push(c as unknown as Concept)
  }

  for (const t of tracks) {
    if (!isObj(t) || !isStrArr(t.concepts)) continue
    for (const id of t.concepts) if (!conceptIds.has(id)) err(`track ${String(t.id)}`, `unknown concept "${id}"`)
  }

  for (const c of validConcepts) {
    if (!Array.isArray(c.prereqs)) continue
    for (const p of c.prereqs) if (!conceptIds.has(p)) err(`concept ${c.id}`, `unknown prereq "${p}"`)
  }

  const byId = new Map(validConcepts.map((c) => [c.id, c]))
  const state = new Map<string, number>()
  const visit = (id: string, path: string[]) => {
    if (state.get(id) === 2) return
    if (state.get(id) === 1) {
      err('prereqs', `cycle: ${[...path.slice(path.indexOf(id)), id].join(' -> ')}`)
      return
    }
    state.set(id, 1)
    for (const p of byId.get(id)?.prereqs ?? []) if (byId.has(p)) visit(p, [...path, id])
    state.set(id, 2)
  }
  for (const id of byId.keys()) visit(id, [])

  return errors
}
