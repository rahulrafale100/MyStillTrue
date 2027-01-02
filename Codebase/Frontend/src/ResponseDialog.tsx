import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import { X } from 'lucide-react'
import { supabase } from './supabase'

export function Dialog({ title, close, children, drawer = false }: {
  title: string; close: () => void; children: ReactNode; drawer?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = ref.current!
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" className={drawer ? 'detail' : ''}
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <div className="dialog-body">
      <header><h2 id="dialog-title">{title}</h2>
        <button className="iconbtn" aria-label="Close" onClick={close}><X /></button>
      </header>
      {children}
    </div>
  </dialog>
}

export function SaveResponse({ close, saved }: {close: () => void; saved: () => void}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const last = useRef({ body: '', key: '' })
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (name: string) => String(form.get(name) ?? '')
    const payload = {
      p_question: value('question'), p_answer: value('answer'), p_model: value('model').trim(),
      p_source: value('source').trim() || 'Manual',
      p_tags: [...new Set(value('tags').split(',').map(t => t.trim()).filter(Boolean))],
    }
    if (!payload.p_question.trim() || !payload.p_answer.trim() || !payload.p_model) {
      setError('Enter a question, answer and model name.')
      return
    }
    const body = JSON.stringify(payload)
    if (last.current.body !== body) last.current = { body, key: crypto.randomUUID() }
    setBusy(true)
    setError('')
    const result = await supabase.rpc('save_response', { ...payload, p_key: last.current.key })
    setBusy(false)
    if (result.error) setError('Could not confirm the save. Try again with the same details.')
    else saved()
  }
  return <Dialog title="Save response" close={() => { if (!busy) close() }}>
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <label>Question<textarea name="question" required rows={2} placeholder="What did you ask?" /></label>
        <label>Answer<textarea name="answer" required rows={7} placeholder="Paste the original answer here" /></label>
        <div className="pair">
          <label>Model<input name="model" required placeholder="Model name" /></label>
          <label>Source (optional)<input name="source" placeholder="Manual" /></label>
        </div>
        <label>Tags (optional)<input name="tags" placeholder="Separate tags with commas" /></label>
        <p>Monitoring is off for new responses.</p>
        {error && <p role="alert">{error}</p>}
        <footer><button className="outline" type="button" onClick={close}>Cancel</button>
          <button className="primary">{busy ? 'Saving…' : 'Save response'}</button></footer>
      </fieldset>
    </form>
  </Dialog>
}
