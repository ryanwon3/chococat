import type { OnlineCommand, OnlineMode, RoomSnapshot } from '../shared/online';

export async function requestRoom(action: { mode: OnlineMode } | { code: string }): Promise<string> {
  const response = await fetch('/api/online/' + ('mode' in action ? 'rooms' : 'join'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
  });
  const data = await response.json() as { code?: string; error?: string };
  if (!response.ok || !data.code) throw new Error(data.error ?? 'The room service is unavailable.');
  return data.code;
}

export function openRoom(code: string, receive: (snapshot: RoomSnapshot) => void,
  notice: (message: string, terminal?: boolean) => void) {
  let closed = false;
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  let lostAt: number | undefined;
  function connect() {
    if (closed) return;
    const url = new URL('/ws/online/' + code, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const connection = new WebSocket(url);
    socket = connection;
    connection.onopen = () => { seq = 0; };
    let announced = false;
    connection.onmessage = event => {
      if (closed || connection !== socket) return;
      const received = JSON.parse(event.data) as RoomSnapshot;
      if (received.kind !== 'room') return;
      lostAt = undefined;
      if (!announced) { announced = true; notice(''); }
      receive(received);
    };
    connection.onclose = event => {
      if (closed || connection !== socket) return;
      if (event.code >= 4400 && event.code < 4500) {
        notice(event.reason || 'Your seat is no longer available.', true);
        return;
      }
      lostAt ??= performance.now();
      if (performance.now() - lostAt >= 15_000) {
        notice('Reconnect window ended. Open Run History to check the result.', true);
      } else {
        notice('Reconnecting… The match continues.');
        retry = setTimeout(connect, 500);
      }
    };
  }
  connect();
  return {
    ready: () => socket?.readyState === WebSocket.OPEN,
    send(command: OnlineCommand) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...command, seq: ++seq }));
    },
    close() {
      closed = true;
      clearTimeout(retry);
      socket?.close();
    },
  };
}
