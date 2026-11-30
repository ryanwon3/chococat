import type { RunCommand, SavedFrame } from '../shared/saved-solo';

export function savedConnection(
  id: string,
  onFrame: (frame: SavedFrame) => void,
  onConnection: (message: string, check: boolean, terminal?: boolean) => void,
) {
  const url = new URL('/ws/saved-solo/' + encodeURIComponent(id), location.origin);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let socket: WebSocket | undefined;
  let stopped = false;
  let seq = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let disconnectedAt: number | undefined;
  function connect() {
    if (stopped) return;
    const connection = new WebSocket(url);
    socket = connection;
    seq = 0;
    connection.onmessage = message => {
      if (stopped || socket !== connection || typeof message.data !== 'string') return;
      const data: SavedFrame = JSON.parse(message.data);
      if (data.kind !== 'frame' || data.result.runId !== id) return;
      disconnectedAt = undefined;
      onConnection('', false);
      onFrame(data);
    };
    connection.onclose = event => {
      if (stopped || socket !== connection) return;
      disconnectedAt ??= performance.now();
      const expired = performance.now() - disconnectedAt >= 15_000;
      const terminal = expired || event.code === 4401;
      onConnection(terminal ? 'Connection lost. Check Run History for the result.' :
        event.code === 4409 ? 'Already playing in another tab. Waiting to reconnect…' : 'Reconnecting to Saved Solo…', true, terminal);
      if (!terminal) retry = setTimeout(connect, 500);
    };
  }
  onConnection('Connecting to Saved Solo…', false);
  connect();
  return {
    ready() { return socket?.readyState === WebSocket.OPEN; },
    send(command: RunCommand) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...command, seq: ++seq }));
    },
    close() {
      stopped = true;
      clearTimeout(retry);
      if (socket && socket.readyState < WebSocket.CLOSING) socket.close();
    },
  };
}
