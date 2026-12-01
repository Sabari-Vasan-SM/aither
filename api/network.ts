import { computeNetworkScope } from './_lib/network.js';
import { getSignalStore } from './_lib/store.js';

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const roomCode = url.searchParams.get('room');
  const scope = await computeNetworkScope(request, roomCode);
  const store = getSignalStore();

  return Response.json(
    {
      ok: true,
      networkId: scope.networkId,
      ipFamily: scope.ipFamily,
      isLocalDev: scope.isLocalDev,
      hasCustomRoom: scope.hasCustomRoom,
      storageMode: store.mode,
    },
    {
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    },
  );
}
