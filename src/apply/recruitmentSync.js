export const RECRUITMENT_SYNC_CHANNEL = 'recruitment-live-2570';
export const RECRUITMENT_SYNC_EVENT = 'recruitment_changed';
export const RECRUITMENT_BROADCAST_CHANNEL = 'swsc-recruitment-2570';

const MAX_SEEN_EVENT_IDS = 50;
const DEBOUNCE_MS = 250;
const FALLBACK_POLL_MS = 20_000;

function createUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const INSTANCE_ID = createUuid();

export function getSyncClientId() {
  return INSTANCE_ID;
}

export function publishLocalRecruitmentSync(partialPayload = {}) {
  const payload = {
    ...(partialPayload && typeof partialPayload === 'object' ? partialPayload : {}),
    eventId: createUuid(),
    senderId: INSTANCE_ID,
    ts: Date.now(),
  };

  if (typeof BroadcastChannel === 'undefined') return payload;

  let bc = null;
  try {
    bc = new BroadcastChannel(RECRUITMENT_BROADCAST_CHANNEL);
    bc.postMessage(payload);
  } catch {
    // Ignore BroadcastChannel errors in restricted browsing contexts
  } finally {
    if (bc) {
      try {
        bc.close();
      } catch {
        // ignore
      }
    }
  }

  return payload;
}

function mergeSyncPayloads(prev, next) {
  if (!prev) return { scope: 'all', ...next };
  const prevScope = prev.scope || 'all';
  const nextScope = next?.scope || 'all';
  const mergedScope = prevScope === nextScope ? prevScope : 'all';
  return {
    ...prev,
    ...next,
    scope: mergedScope,
  };
}

export function subscribeRecruitmentSync(supabaseClient, { onSync, onStatusChange } = {}) {
  let disposed = false;
  let channelStatus = 'INITIAL';
  let debounceTimer = null;
  let pendingPayload = null;
  let inFlight = false;
  let queuedPayload = null;

  const seenEventIds = new Set();
  const seenEventOrder = [];

  const rememberEventId = (eventId) => {
    if (!eventId) return true;
    if (seenEventIds.has(eventId)) return false;
    seenEventIds.add(eventId);
    seenEventOrder.push(eventId);
    while (seenEventOrder.length > MAX_SEEN_EVENT_IDS) {
      const oldest = seenEventOrder.shift();
      if (oldest !== undefined) seenEventIds.delete(oldest);
    }
    return true;
  };

  const flushSync = async () => {
    if (disposed) return;
    const payloadToRun = pendingPayload || { scope: 'all', reason: 'sync' };
    pendingPayload = null;

    if (inFlight) {
      queuedPayload = mergeSyncPayloads(queuedPayload, payloadToRun);
      return;
    }

    inFlight = true;
    try {
      if (typeof onSync === 'function') {
        await onSync(payloadToRun);
      }
    } catch {
      // Keep sync subscription alive even if a refresh attempt fails
    } finally {
      inFlight = false;
      if (!disposed && queuedPayload) {
        const followUp = queuedPayload;
        queuedPayload = null;
        scheduleSync(followUp);
      }
    }
  };

  function scheduleSync(incoming = {}) {
    if (disposed) return;
    pendingPayload = mergeSyncPayloads(pendingPayload, incoming);
    if (inFlight) {
      queuedPayload = mergeSyncPayloads(queuedPayload, pendingPayload);
      pendingPayload = null;
      return;
    }
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void flushSync();
    }, DEBOUNCE_MS);
  }

  const handleIncomingEvent = (rawPayload, defaultReason) => {
    if (disposed || !rawPayload || typeof rawPayload !== 'object') return;
    if (rawPayload.senderId && rawPayload.senderId === INSTANCE_ID) return;
    if (rawPayload.eventId && !rememberEventId(rawPayload.eventId)) return;

    scheduleSync({
      ...rawPayload,
      scope: rawPayload.scope || 'all',
      reason: rawPayload.reason || defaultReason,
    });
  };

  let channel = null;
  if (supabaseClient && typeof supabaseClient.channel === 'function') {
    channel = supabaseClient
      .channel(RECRUITMENT_SYNC_CHANNEL, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: RECRUITMENT_SYNC_EVENT }, (message) => {
        const payload = message?.payload ?? message;
        handleIncomingEvent(payload, 'realtime_broadcast');
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'recruitment_settings' },
        (pgPayload) => {
          if (disposed) return;
          scheduleSync({
            scope: 'settings',
            reason: 'postgres_changes',
            eventType: pgPayload?.eventType || '*',
            ts: Date.now(),
          });
        },
      )
      .subscribe((status) => {
        if (disposed) return;
        channelStatus = status;
        if (typeof onStatusChange === 'function') {
          onStatusChange(status);
        }
      });
  }

  let bc = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel(RECRUITMENT_BROADCAST_CHANNEL);
      bc.onmessage = (event) => {
        handleIncomingEvent(event?.data, 'broadcast_channel');
      };
    } catch {
      bc = null;
    }
  }

  const handleVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      scheduleSync({ scope: 'all', reason: 'visibility', ts: Date.now() });
    }
  };

  const handleWindowFocus = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      scheduleSync({ scope: 'all', reason: 'visibility', ts: Date.now() });
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('focus', handleWindowFocus);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  const pollIntervalId = typeof setInterval !== 'undefined'
    ? setInterval(() => {
        if (disposed) return;
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
        if (channelStatus === 'SUBSCRIBED') return;
        scheduleSync({ scope: 'all', reason: 'fallback_poll', ts: Date.now() });
      }, FALLBACK_POLL_MS)
    : null;

  return () => {
    disposed = true;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (pollIntervalId) {
      clearInterval(pollIntervalId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleWindowFocus);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    }
    if (bc) {
      try {
        bc.onmessage = null;
        bc.close();
      } catch {
        // ignore
      }
    }
    if (channel) {
      try {
        if (typeof supabaseClient?.removeChannel === 'function') {
          void supabaseClient.removeChannel(channel);
        } else if (typeof channel.unsubscribe === 'function') {
          void channel.unsubscribe();
        }
      } catch {
        // ignore
      }
    }
  };
}
