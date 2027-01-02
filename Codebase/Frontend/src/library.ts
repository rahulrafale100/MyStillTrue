import { useEffect, useState } from 'react'
import { supabase } from './supabase'

export const filters = ['All responses', 'Needs review', 'Monitoring', 'Tracking', 'Saved only'] as const
export type Filter = typeof filters[number]
export type Entry = {
  response_id: string
  question: string
  tags: string[]
  saved_at: string
  source: string
  model: string
  validation_enabled: boolean
  topic_tracking_enabled: boolean
}

const monitoring = 'validation_enabled.eq.true,topic_tracking_enabled.eq.true'
export const pageSize = 10

export function useOverview(userId: string, revision: number) {
  const [state, setState] = useState<{ name?: string; total?: number; monitored?: number; failed?: boolean }>({})
  useEffect(() => {
    const controller = new AbortController()
    const count = () => supabase.from('current_responses').select('response_id', { count: 'exact', head: true })
    Promise.all([
      count().abortSignal(controller.signal),
      count().or(monitoring).abortSignal(controller.signal),
      supabase.from('profiles').select('owner_name').eq('owner_id', userId).abortSignal(controller.signal).maybeSingle(),
    ]).then(([all, active, profile]) => {
      if (!controller.signal.aborted) setState({
        name: profile.data?.owner_name,
        total: all.count ?? undefined,
        monitored: active.count ?? undefined,
        failed: !!(all.error || active.error),
      })
    })
    return () => controller.abort()
  }, [userId, revision])
  return state
}

type Results = { items: Entry[]; count: number } | { error: string }
export function useResponses(query: string, filter: Filter, page: number, revision: number, tag: string) {
  const [results, setResults] = useState<Results>()
  useEffect(() => {
    setResults(undefined)
    if (filter === 'Needs review') return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      // The current version's timestamp covers both the initial save and later edits.
      let request = supabase.from('response_details')
        .select('response_id,question,tags,source,model,saved_at,validation_enabled,topic_tracking_enabled', { count: 'exact' })
      if (tag) request = request.contains('tags', [tag])
      if (filter === 'Tracking') request = request.eq('topic_tracking_enabled', true)
      if (filter === 'Monitoring') request = request.or(monitoring)
      if (filter === 'Saved only') request = request.eq('validation_enabled', false).eq('topic_tracking_enabled', false)
      if (query.trim()) {
        // Quote each PostgREST filter value so punctuation stays part of the search.
        const term = query.trim().replace(/[\\%_]/g, '\\$&')
        const pattern = JSON.stringify('%' + term + '%')
        request = request.or(['question', 'answer', 'source', 'model'].map(column =>
          column + '.ilike.' + pattern).join(','))
      }
      const { data, count, error } = await request.order('version_created_at', { ascending: false })
        .order('response_id').range(page * pageSize, (page + 1) * pageSize - 1).abortSignal(controller.signal)
      if (!controller.signal.aborted) setResults(error ? { error: 'Unable to load your saved responses.' }
        : { items: data, count: count ?? data.length })
    }, query ? 220 : 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, filter, page, revision, tag])
  return results
}
