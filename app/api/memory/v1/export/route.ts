// GET /api/memory/v1/export — the person's memory as a JSON file: every memory with where it came from and where it
// is used, their settings, their project links, and the content-free record of what was done to it.

import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { admit } from '@/lib/memory/http';
import { exportAll } from '@/lib/memory/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const a = await admit(req);
  if (!a.ok) return a.res;
  const data = await exportAll(a.who);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="socria-memory-${day}.json"`,
      'cache-control': 'no-store',
    },
  });
}
