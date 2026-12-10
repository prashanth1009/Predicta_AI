import { useEffect, useMemo } from 'react'
import { supabase } from '../lib/supabase'

/**
 * Subscribe to Supabase Realtime postgres_changes for one or more owner-scoped tables.
 * Defers socket creation past React StrictMode's immediate dev unmount/remount cycle
 * and removes the channel cleanly on unmount.
 */
export function useRealtimeTable({ table, filter, tables = null, enabled = true, onChange }) {
  const subscriptionsKey = useMemo(() => {
    const list = Array.isArray(tables) && tables.length > 0
      ? tables
      : table
        ? [{ table, filter }]
        : []
    return JSON.stringify(list)
  }, [table, filter, tables])

  useEffect(() => {
    if (!supabase || !enabled || !onChange) return undefined

    const targets = JSON.parse(subscriptionsKey)
    if (!targets.length) return undefined

    let cancelled = false
    let channel = null

    const timerId = setTimeout(() => {
      if (cancelled) return
      const channelName = `predicta:${targets.map((t) => `${t.table}:${t.filter || 'all'}`).join('|')}`
      let builder = supabase.channel(channelName)
      for (const target of targets) {
        builder = builder.on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: target.table,
            ...(target.filter ? { filter: target.filter } : {}),
          },
          (payload) => {
            onChange(payload)
          },
        )
      }
      channel = builder.subscribe()
    }, 50)

    return () => {
      cancelled = true
      clearTimeout(timerId)
      if (channel) {
        supabase.removeChannel(channel)
      }
    }
  }, [subscriptionsKey, enabled, onChange])
}
