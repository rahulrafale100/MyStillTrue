import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { User } from '@supabase/supabase-js'
import {
  Bell, Bookmark, ChevronRight, LayoutGrid, LockKeyhole, LogOut, Menu,
  PanelLeftClose, PanelLeftOpen, Plus, Radar, Search, Settings, ShieldCheck, TriangleAlert, X,
} from 'lucide-react'
import { supabase } from './supabase'
import { filters, pageSize, useOverview, useResponses, type Entry, type Filter } from './library'
import { Dialog, SaveResponse } from './ResponseDialog'
import { ResponseDetail } from './ResponseDetail'
import { Theme, usePreference } from './Theme'
import './dashboard.css'

const nav = [
  ['Overview', LayoutGrid], ['Knowledge library', Bookmark], ['Tracked topics', Radar],
  ['Notifications', Bell], ['Settings', Settings],
] as const

type Panel = 'Save' | 'Notifications' | 'Settings' | 'Tracked topics' | {response_id: string}

function linkedResponse() {
  const id = location.pathname.match(/^\/responses\/([a-f0-9-]{36})$/i)?.[1]
  return id ? { response_id: id } : null
}

export function Dashboard({user}: {user: User}) {
  const [collapsed, collapse] = usePreference('mystilltrue.sidebar.collapsed', 'false')
  const [accent, setAccent] = usePreference('mystilltrue.theme.v1', '#C64B83')
  const color = /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#C64B83'
  const [mobile, setMobile] = useState(false)
  const [library, showLibrary] = useState(location.pathname === '/library' || !!linkedResponse())
  const [tag, setTag] = useState('')
  const [notice, setNotice] = useState('')
  const [panel, setPanel] = useState<Panel | null>(linkedResponse)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('All responses')
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const [logoutError, setLogoutError] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const table = useRef<HTMLElement>(null)
  const overview = useOverview(user.id, revision)
  const results = useResponses(query, filter, page, revision, tag)
  const metadataName = user.user_metadata?.full_name
  const name = overview.name || (typeof metadataName === 'string' && metadataName.trim()) || user.email || 'My workspace'
  const title = library ? 'Knowledge library' : 'Overview'
  const stats = [
    ['Saved responses', overview.total, Bookmark, '', 'Your original Q&A', 'All responses'],
    ['Monitoring', overview.monitored, ShieldCheck, '', 'Validation or tracking', 'Monitoring'],
    ['Needs review', undefined, TriangleAlert, 'amber', 'No checks yet', 'Needs review'],
    ['Topic developments', undefined, Radar, 'blue', 'No updates yet', 'Tracking'],
  ] as const

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === 'Escape') setMobile(false)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        setMobile(false)
        search.current?.focus()
      }
    }
    const viewport = window.matchMedia('(max-width: 760px)')
    const dismiss = () => setMobile(false)
    viewport.addEventListener('change', dismiss)
    window.addEventListener('keydown', shortcut)
    return () => {
      viewport.removeEventListener('change', dismiss)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])

  useEffect(() => {
    document.title = title + ' | MyStillTrue'
  }, [title])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function navigate() {
      const response = linkedResponse()
      showLibrary(location.pathname === '/library' || !!response)
      setPanel(response)
      reset()
    }
    window.addEventListener('popstate', navigate)
    return () => window.removeEventListener('popstate', navigate)
  }, [])

  function setLibrary(next: boolean) {
    const path = next ? '/library' : '/dashboard'
    if (location.pathname !== path) history.pushState(null, '', path)
    showLibrary(next)
    setTag('')
  }
  function openResponse(item: Entry) {
    history.replaceState(null, '', '/responses/' + item.response_id)
    setPanel(item)
  }
  function select(next: Filter, scroll = false) {
    setFilter(next)
    setPage(0)
    if (scroll) table.current?.scrollIntoView({block:'start'})
  }
  function reset() {
    setQuery('')
    setTag('')
    select('All responses')
    window.scrollTo(0, 0)
  }
  async function logout() {
    const {error} = await supabase.auth.signOut({scope:'local'})
    if (error) { setPanel('Settings'); setLogoutError(true) }
  }
  function close() {
    if (linkedResponse()) history.replaceState(null, '', library ? '/library' : '/dashboard')
    setPanel(null)
  }
  const refresh = () => setRevision(value => value + 1)
  const retry = <button className="foot-link" onClick={refresh}>Try again</button>
  const compact = collapsed === 'true'
  return <div className="workspace" style={{'--brand-sw': color} as CSSProperties}>
    <div className={compact ? 'app sidebar-collapsed' : 'app'}>
      {mobile && <button className="shade" aria-label="Dismiss menu" onClick={() => setMobile(false)} />}
      <aside className={mobile ? 'side open' : 'side'} id="sidebar">
        <div className="brand"><span className="logo"><ShieldCheck /></span><span className="brand-title">MyStillTrue</span>
          <button className="side-close" aria-label="Close sidebar" onClick={() => setMobile(false)}><X /></button>
        </div>
        <div className="side-label">Workspace</div>
        <nav className="nav">{nav.map(([label, Icon]) =>
          <button key={label} aria-label={label} title={label} className={label === title ? 'active' : ''}
            aria-current={label === title ? 'page' : undefined} onClick={() => {
              setMobile(false)
              if (label === 'Overview' || label === 'Knowledge library') {
                setLibrary(label === 'Knowledge library')
                reset()
              } else setPanel(label)
            }}><Icon /><span className="nav-text">{label}</span></button>)}</nav>
        <div className="spacer" />
        <div className="side-bottom">
          <div className="profile"><span className="avatar">{name[0].toUpperCase()}</span>
            <div className="profile-text">{name}<span className="sub">Personal library</span></div></div>
          <div className="nav"><button onClick={logout} aria-label="Sign out" title="Sign out"><LogOut /><span className="nav-text">Sign out</span></button></div>
        </div>
      </aside>
      <main className="main" inert={mobile}>
        <header className="topbar">
          <button className="iconbtn mobile-toggle" aria-label="Menu" onClick={() => setMobile(true)}><Menu /></button>
          <div className="top-left">
            <button className="iconbtn desktop-collapse" aria-expanded={!compact} aria-controls="sidebar"
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => collapse(String(!compact))}>
              {compact ? <PanelLeftOpen /> : <PanelLeftClose />}</button>
            <div className="crumb">Workspace / <b>{title}</b></div>
          </div>
          <div className="top-actions">
            <label className="searchbox"><Search />
              <input type="search" aria-label="Search responses" ref={search} placeholder="Search…"
                value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} />
              {!query && <kbd>⌘ K</kbd>}
            </label>
            <Theme color={color} change={setAccent} />
            <button className="iconbtn" aria-label="Notifications" onClick={() => setPanel('Notifications')}><Bell /></button>
            <button className="primary" aria-label="Save Response" onClick={() => setPanel('Save')}><Plus />Save Response</button>
          </div>
        </header>
        <div className="content">
          <div className="page-heading">
            <div><span className="eyebrow">MyStillTrue / Personal knowledge</span>
              <h1>{library ? title : 'Your knowledge overview'}</h1>
              <p>{library ? 'Find and manage your saved AI responses.' : 'Find what you saved. Understand what changed. Decide what to do next.'}</p></div>
            <span className="private-tag"><LockKeyhole /> Private workspace</span>
          </div>
          {!library && <>
            <div className="hero">
              <div><span className="eyebrow">Your knowledge, kept current</span>
                <h2>What you learned yesterday.<br />Verified for today.</h2>
                <p>Save useful AI answers, check what still holds true, and follow the topics that matter to you.</p>
                <button className="hero-link" onClick={() => {setLibrary(true); reset()}}><Bookmark />Open knowledge library</button>
              </div>
              <div className="hero-right"><span className="label">CLAIM HEALTH</span>
                <div className="health">No claims evaluated yet</div>
                <div className="bar" aria-hidden="true" />
                <div className="bar-caption">Claim results will appear here when validation is available.</div>
              </div>
            </div>
            {overview.failed && <p role="alert">Unable to load your totals. {retry}</p>}
            <div className="stats">{stats.map(([label, value, Icon, tone, note, next]) =>
              <button key={label} className="stat" onClick={() => select(next, true)}>
                <span className="stat-head"><span className={'stat-icon '+tone}><Icon /></span>{label}</span>
                <strong>{value ?? '—'}</strong><span className="stat-note">{note}</span>
              </button>)}</div>
          </>}
          <section className="panel" ref={table}>
            <div className="panel-head"><div><h2>{library ? 'All responses' : 'Your saved knowledge'}</h2>
              <p>Most recently saved or updated first.</p></div>
              {library && <button className="outline" onClick={refresh}>Refresh</button>}
            </div>
            {tag && <button className="tag selected-tag" onClick={() => {setTag(''); setPage(0)}}>{tag} <X size={14} /></button>}
            <div className="tabs">{filters.map(item =>
              <button className={'tab '+(item === filter ? 'active' : '')} aria-pressed={item === filter}
                onClick={() => select(item)} key={item}>{item}</button>)}</div>
            {filter === 'Needs review' ? <div className="empty">No review results yet. Answer validation is unavailable.</div>
              : !results ? <div className="empty" role="status">Loading responses…</div>
              : 'error' in results ? <div className="empty" role="alert">{results.error} {retry}</div>
              : !results.items.length ? <div className="empty">
                {query || tag || filter !== 'All responses' || page ? <>No matching responses. <button className="foot-link" onClick={reset}>Clear filters</button></>
                  : <><Bookmark /><h3>Your library is empty</h3><p>Save a question and answer to find it here.</p>
                    <button className="foot-link" onClick={() => setPanel('Save')}>Save your first response</button></>}
              </div> : <>
                <div className="table-wrap"><table className="table">
                  <thead><tr><th>Question / source</th><th>Validity</th><th>Monitoring</th><th>Last checked</th><th /></tr></thead>
                  <tbody>{results.items.map(item => <ResponseRow key={item.response_id} item={item} open={() => openResponse(item)} filterTag={value => {setPage(0); setTag(value)}} />)}</tbody>
                </table></div>
                <div className="panel-footer"><span>{page * pageSize + 1}–{page * pageSize + results.items.length} of {results.count} responses</span>
                  {results.count > pageSize && <div>
                    <button className="foot-link" disabled={!page} onClick={() => setPage(page-1)}>Previous</button>
                    <button className="foot-link" disabled={(page+1)*pageSize >= results.count} onClick={() => setPage(page+1)}>Next</button>
                  </div>}
                </div>
              </>}
          </section>
        </div>
      </main>
    </div>
    {notice && <div className="notice" role="status">{notice}</div>}
    {panel === 'Save' && <SaveResponse close={close} saved={() => {close(); reset(); refresh()}} />}
    {panel && typeof panel === 'object' && <ResponseDetail id={panel.response_id} close={close}
      refresh={() => { setPage(0); refresh() }} removed={message => {
        close()
        if (results && 'items' in results && results.items.length === 1 && page) setPage(page-1)
        refresh()
        setNotice(message)
      }} />}
    {panel === 'Settings' && <Dialog title="Settings" close={close}>
      <h3>{name}</h3><p>{user.email}</p>
      <Theme color={color} change={setAccent} />
      {logoutError && <p role="alert">Unable to sign out. Try again.</p>}
      <footer><button className="outline" onClick={logout}><LogOut />Sign out</button></footer>
    </Dialog>}
    {panel === 'Notifications' && <Dialog title={panel} close={close}><p>Notifications will appear here when automated checks are available.</p></Dialog>}
    {panel === 'Tracked topics' && <Dialog title={panel} close={close}><p>Topic updates are unavailable until topic tracking is connected.</p>
      <button className="outline" onClick={() => {close(); setLibrary(true); setQuery(''); select('Tracking')}}>View responses with tracking enabled</button>
    </Dialog>}
  </div>
}

function ResponseRow({ item, open, filterTag }: { item: Entry; open: () => void; filterTag: (tag: string) => void }) {
  const source = item.source || 'Manual'
  const active = item.validation_enabled || item.topic_tracking_enabled
  return <tr onClick={open}>
    <td><div className="qcell">
      <span className={'source-icon '+source.toLowerCase().replace(/[^a-z]/g,'')}>{source === 'Claude' ? '✳' : source[0].toUpperCase()}</span>
      <div><button className="question">{item.question}</button>
        <div className="meta">{source} · {item.model}{item.tags.map((tag,i) => <button className="tag" key={i} title={'Filter by '+tag} onClick={e => {e.stopPropagation(); filterTag(tag)}}>{tag}</button>)}</div></div>
    </div></td>
    <td><span className="chip saved"><i />{active ? 'Not checked yet' : 'Saved only'}</span></td>
    <td><div className="modes">
      {item.validation_enabled && <span className="mode"><ShieldCheck /> Validate</span>}
      {item.topic_tracking_enabled && <span className="mode"><Radar /> Track</span>}
      {!active && <span className="mode">Off</span>}
    </div></td>
    <td className="last-check">—</td><td><ChevronRight size={16} /></td>
  </tr>
}
