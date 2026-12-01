// Connects to the Node.js server: loads devices + history over REST, then
// keeps everything live over a WebSocket that reconnects by itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { applyMessage, emptyState, HISTORY_POINTS, setHistory, wsUrlFor } from './logic';

export function useDashboard(serverUrl, apiKey) {
  const [state, setState] = useState(emptyState);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const wsRef = useRef(null);

  const headers = apiKey ? { 'X-API-Key': apiKey } : {};

  const request = useCallback(async (path, options = {}) => {
    const res = await fetch(`${serverUrl}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...headers, ...(options.headers || {}) },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    return body;
  }, [serverUrl, apiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!serverUrl) return undefined;
    let closed = false;
    let retry = null;
    setState(emptyState);

    const loadHistory = async () => {
      try {
        const devices = await request('/api/devices');
        setState((s) => applyMessage(s, { type: 'devices', devices }));
        for (const d of devices) {
          const points = await request(`/api/devices/${d.id}/telemetry?limit=${HISTORY_POINTS}`);
          setState((s) => setHistory(s, d.id, points));
        }
        setError('');
      } catch (e) {
        setError(`Cannot reach ${serverUrl}: ${e.message}`);
      }
    };

    const connect = () => {
      const ws = new WebSocket(wsUrlFor(serverUrl, apiKey));
      wsRef.current = ws;
      ws.onopen = () => { setConnected(true); setError(''); loadHistory(); };
      ws.onmessage = (e) => {
        try { setState((s) => applyMessage(s, JSON.parse(e.data))); } catch { /* ignore bad frames */ }
      };
      ws.onclose = () => {
        setConnected(false);
        if (!closed) retry = setTimeout(connect, 2000);
      };
      ws.onerror = () => setError(`Cannot reach ${serverUrl}`);
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      if (wsRef.current) wsRef.current.close();
    };
  }, [serverUrl, apiKey, request]);

  const sendCommand = useCallback(
    (deviceId, command, args) => request(`/api/devices/${deviceId}/commands`, {
      method: 'POST', body: JSON.stringify({ command, args }),
    }).catch((e) => setError(e.message)),
    [request],
  );

  const testConnection = useCallback(() => request('/api/health'), [request]);

  return { state, connected, error, sendCommand, testConnection };
}
