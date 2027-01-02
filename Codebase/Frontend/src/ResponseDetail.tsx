import { useEffect, useState } from 'react'
import { Clock3, Pencil, Trash2, TriangleAlert } from 'lucide-react'
import { supabase } from './supabase'
import { Dialog } from './ResponseDialog'
import type { Entry } from './library'
import './detail.css'

type Draft = { answer: string; model: string; source: string }
type Version = Draft & { version: number; created_at?: string }
type Details = Entry & {
  answer: string
  current_version: number
  version_created_at: string
  previous_version: Version | null
}
type Props = { id: string; close: () => void; refresh: () => void; removed: (message: string) => void }
type Stage = 'view' | 'edit' | 'preview' | 'delete'
const titles = {view:'Saved response', edit:'Update saved response', preview:'Preview changes', delete:'Delete saved response?'}
const tabs = ['Current answer', 'Validation', 'Developments', 'Monitoring'] as const

function VersionCard({ label, version }: {label: string; version: Version}) {
  return <article className="version-card">
    <header>{label}<span>v{version.version}</span></header>
    <div className="meta">{version.source} · {version.model}</div>
    {version.created_at && <time dateTime={version.created_at}>{new Date(version.created_at).toLocaleString()}</time>}
    <div className="version-text">{version.answer}</div>
  </article>
}

export function ResponseDetail({ id, close, refresh, removed }: Props) {
  const [details, setDetails] = useState<Details>()
  const [revision, reload] = useState(0)
  const [stage, setStage] = useState<Stage>('view')
  const [tab, setTab] = useState<typeof tabs[number]>('Current answer')
  const [draft, setDraft] = useState<Draft>({answer:'', model:'', source:''})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [conflict, setConflict] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    supabase.from('response_details').select('*').eq('response_id', id)
      .abortSignal(controller.signal).maybeSingle().then(({data, error}) => {
        if (controller.signal.aborted) return
        if (error) setError('Unable to load the saved response.')
        else if (!data) setError('This response is no longer available.')
        else setDetails(data)
      })
    return () => controller.abort()
  }, [id, revision])

  function change(next: Stage) {
    setError('')
    setMessage('')
    setConflict(false)
    setStage(next)
  }
  function readLatest(message = '') {
    change('view')
    setTab('Current answer')
    setDetails(undefined)
    setMessage(message)
    reload(n => n + 1)
    refresh()
  }
  function cancel() {
    if (busy) return
    if (conflict) readLatest()
    else if (stage === 'view') close()
    else change('view')
  }

  if (!details) return <Dialog title="Saved response" close={close} drawer>
    {error ? <><p role="alert">{error}</p><button className="outline" onClick={() => readLatest()}>Reload</button></>
      : <p role="status">Loading answer…</p>}
  </Dialog>

  const current: Version = { ...details, version: details.current_version, created_at: details.version_created_at }
  const previous = details.previous_version
  const question = <div className="original"><div className="meta">Original question</div>{details.question}</div>
  const update = <button className="primary" onClick={() => {
    setDraft({ answer: current.answer, model: current.model, source: current.source })
    change('edit')
  }}><Pencil />Update answer</button>

  async function commit() {
    if (busy || conflict || (stage !== 'delete' && stage !== 'preview')) return
    setBusy(true)
    setError('')
    const args = {p_response_id: id, p_expected_version: current.version}
    const deleting = stage === 'delete'
    const { data, error } = deleting
      ? await supabase.rpc('delete_response', args)
      : await supabase.rpc('replace_response_answer', {
          ...args, p_answer: draft.answer, p_model: draft.model, p_source: draft.source,
        })
    setBusy(false)
    if (data?.error === 'unavailable') {
      removed('This response is no longer available.')
    } else if (data?.error === 'conflict') {
      setConflict(true)
      setError('This answer changed since you opened it. Review the latest version before trying again.')
    } else if (error || (deleting ? data?.deleted !== true : data?.version !== current.version + 1)) {
      setError(error?.code === 'PGRST202' ? 'This action is not configured on the server.'
        : 'Could not confirm the change. Reload the response to check its current version.')
    } else if (deleting) {
      removed('Response and all saved versions deleted.')
    } else {
      readLatest('Answer updated. All previous versions are retained.')
    }
  }

  const feedback = error && <p role="alert">{error}</p>
  const retry = <button className="outline" onClick={() => readLatest()}>Reload latest version</button>
  return <Dialog key={stage} title={titles[stage]} close={cancel} drawer={stage === 'view'}>
    {stage === 'view' && <>
      <h2 className="question-title">{details.question}</h2>
      <div className="meta">{details.source} · Saved {new Date(details.saved_at).toLocaleDateString()}
        {details.tags.map((tag,i) => <span key={i} className="tag">{tag}</span>)}</div>
      <div className="tabs">{tabs.map(label =>
        <button key={label} aria-pressed={tab === label} className={'tab '+(tab === label ? 'active' : '')}
          onClick={() => setTab(label)}>{label}</button>)}</div>
      {message && <p role="status">{message}</p>}
      {tab === 'Current answer' && <>
        <div className="versions">
          <VersionCard version={current} label="Current answer" />
          {previous && <VersionCard version={previous} label="Previous answer" />}
        </div>
        {current.version > 2 && <p>Showing the latest two of {current.version} saved versions.</p>}
      </>}
      {tab === 'Validation' && <><h3>Not checked yet</h3><p>There are no validation results for this version.</p></>}
      {tab === 'Developments' && <p>No topic updates are available yet.</p>}
      {tab === 'Monitoring' && <><p>Answer validation · {details.validation_enabled ? 'On' : 'Off'}</p>
        <p>Topic tracking · {details.topic_tracking_enabled ? 'On' : 'Off'}</p></>}
      <footer className="detail-actions">
        <button className="outline danger" onClick={() => change('delete')}><Trash2 />Delete response</button>
        {update}
      </footer>
    </>}
    {stage === 'edit' && <form onSubmit={e => {
      e.preventDefault()
      if (!draft.answer.trim() || !draft.model.trim()) return setError('Enter an answer and a model name.')
      if (draft.answer === current.answer) return setError('Change the answer before previewing a new version.')
      setDraft({...draft, model: draft.model.trim(), source: draft.source.trim() || 'Manual'})
      change('preview')
    }}>
      {question}
      <label>New answer<textarea required rows={8} value={draft.answer} onChange={e => setDraft({...draft, answer:e.target.value})} /></label>
      <div className="pair">
        <label>Model<input required value={draft.model} onChange={e => setDraft({...draft, model:e.target.value})} /></label>
        <label>Source (optional)<input value={draft.source} onChange={e => setDraft({...draft, source:e.target.value})} /></label>
      </div>
      <p>The question, link, tags, monitoring schedule and topic selections will stay the same.</p>
      {feedback}
      <footer><button className="outline" type="button" onClick={cancel}>Cancel</button>
        <button className="primary">Preview changes</button></footer>
    </form>}
    {stage === 'preview' && <>
      {question}
      <div className="versions">
        <VersionCard version={{...draft, version: current.version + 1}} label="New answer" />
        <VersionCard version={current} label="Current answer" />
      </div>
      <p><Clock3 size={15} /> All versions will be kept. The new answer starts as “Not checked yet.”</p>
      {feedback}
      <footer>
        <button className="outline" disabled={busy} onClick={cancel}>Cancel</button>
        {!conflict && <button className="outline" disabled={busy} onClick={() => change('edit')}>Back to edit</button>}
        {error ? retry : <button className="primary" disabled={busy} onClick={commit}>{busy ? 'Saving…' : 'Save new version'}</button>}
      </footer>
    </>}
    {stage === 'delete' && <>
      {question}
      <div className="delete-warning"><TriangleAlert size={20} /><div>
        <strong>This permanently deletes {current.version === 1 ? 'the only saved version' : 'all '+current.version+' saved versions'}.</strong>
        <p>The question, answers, tags and monitoring settings will be removed. This cannot be undone.</p>
      </div></div>
      <p>The original chatbot conversation will stay intact.</p>
      {feedback}
      <footer>
        <button className="outline" autoFocus disabled={busy} onClick={cancel}>Cancel</button>
        {error ? retry : <button className="primary danger" disabled={busy} onClick={commit}><Trash2 />{busy ? 'Deleting…' : 'Delete response'}</button>}
      </footer>
    </>}
  </Dialog>
}
