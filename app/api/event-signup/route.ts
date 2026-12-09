// Proxy for event signups. Streams the multipart form through to the
// platform API; enforces the 4 MB CV cap before forwarding (Vercel's own
// request ceiling is 4.5 MB). Mirrors app/api/apply/route.ts.
import { NextRequest, NextResponse } from 'next/server';

const MAX_CV_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const upstream = process.env.SIGNUP_UPSTREAM_URL;
  const secret = process.env.SIGNUP_SHARED_SECRET;
  if (!upstream || !secret) {
    return NextResponse.json({ error: 'temporarily_unavailable' }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'invalid_form' }, { status: 400 });
  }
  if (typeof form.get('event') !== 'string') {
    return NextResponse.json({ error: 'invalid_event' }, { status: 400 });
  }
  const cv = form.get('cv');
  if (!(cv instanceof File)) {
    return NextResponse.json({ error: 'cv_not_pdf' }, { status: 400 });
  }
  if (cv.size > MAX_CV_BYTES) {
    return NextResponse.json({ error: 'cv_too_large' }, { status: 413 });
  }
  // A PDF by its first bytes, not cv.type: browsers guess the type from
  // the extension, so a real PDF saved without ".pdf" arrives as "" and
  // was refused (2026-12-09). The API checks the same bytes.
  const head = new TextDecoder().decode(await cv.slice(0, 5).arrayBuffer());
  if (head !== '%PDF-') {
    return NextResponse.json({ error: 'cv_not_pdf' }, { status: 400 });
  }

  try {
    const res = await fetch(`${upstream}/event-signup`, {
      method: 'POST',
      headers: {
        'X-OQTS-Secret': secret,
        'X-Client-IP': request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown',
      },
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    return NextResponse.json(await res.json().catch(() => ({})), { status: res.status });
  } catch {
    return NextResponse.json({ error: 'temporarily_unavailable' }, { status: 503 });
  }
}
