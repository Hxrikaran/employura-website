/**
 * Server-Sent Events (SSE) broadcaster for live job board updates.
 */
const sseClients = new Set();
let lastUpdated = Date.now();
let heartbeatTimer = null;

function startHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(() => {
    if (sseClients.size === 0) return;
    const ping = `: ping ${Date.now()}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(ping);
      } catch (_err) {
        sseClients.delete(client);
      }
    }
  }, 15000);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }
}

function registerSSEClient(req, res, initialPayload) {
  startHeartbeat();

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  res.write(`event: init\ndata: ${JSON.stringify({ ...initialPayload, lastUpdated })}\n\n`);
  sseClients.add(res);

  req.on('close', () => {
    sseClients.delete(res);
  });
}

function broadcastSSE(eventType, data) {
  lastUpdated = Date.now();
  const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch (_err) {
      sseClients.delete(client);
    }
  }
}

function getLastUpdated() {
  return lastUpdated;
}

module.exports = {
  registerSSEClient,
  broadcastSSE,
  getLastUpdated
};
