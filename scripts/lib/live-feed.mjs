// A stand-in for Supabase Realtime, inside a check's browser: it answers the
// app's WebSocket and sends it live events. Nothing leaves the machine.
//
//   const feed = await liveFeed(context);   before the page opens
//   feed.listening()                        whether the app listens by now
//   feed.tokens()                           whose access tokens it sent, in order
//   feed.insert(sighting)                   a new sighting, as the database sends it
//   feed.remove(id)                         a sighting that was taken down
//   feed.hide(id)                           one that a moderator hid, on the app's second channel
//   liveFeed(context, { refuse: "map-removals" })   that channel can't be joined

export async function liveFeed(context, { refuse } = {}) {
  const sockets = [];
  const tokens = [];
  await context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    const state = { ws, joins: [] };
    sockets.push(state);
    ws.onMessage((raw) => {
      let frame;
      try {
        frame = JSON.parse(String(raw));
      } catch {
        return;
      }
      const [joinRef, ref, topic, event, payload] = frame;
      if (payload?.access_token) tokens.push(payload.access_token);
      if (event === "phx_join") {
        const changes = (payload?.config?.postgres_changes ?? []).map((filter, i) => ({ ...filter, id: 7000 + i }));
        if (refuse && topic === `realtime:${refuse}`) {
          ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "error", response: { reason: "refused" } }]));
          return;
        }
        state.joins.push({ joinRef, topic, ids: changes.map((c) => c.id), tables: changes.map((c) => c.table) });
        ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: changes } }]));
      } else if (ref) {
        ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response: {} }]));
      }
    });
  });
  const send = (change) => {
    for (const { ws, joins } of sockets) {
      for (const join of joins) {
        if (!join.tables.includes(change.table ?? "sightings")) continue;
        ws.send(
          JSON.stringify([
            join.joinRef,
            null,
            join.topic,
            "postgres_changes",
            {
              ids: join.ids,
              data: {
                schema: "public",
                table: "sightings",
                commit_timestamp: new Date().toISOString(),
                columns: [],
                errors: null,
                ...change,
              },
            },
          ]),
        );
      }
    }
  };
  return {
    tokens: () => [...tokens],
    listening: () => sockets.some((s) => s.joins.length > 0),
    insert: (record) => send({ type: "INSERT", record }),
    // As the database sends it: only the id, with the type of its column.
    remove: (id) => send({ type: "DELETE", columns: [{ name: "id", type: "uuid" }], old_record: { id } }),
    hide: (id) =>
      send({ type: "DELETE", table: "map_removals", columns: [{ name: "sighting_id", type: "uuid" }], old_record: { sighting_id: id } }),
  };
}
