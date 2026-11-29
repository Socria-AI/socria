// app/ux-v0/review/[token]/page.tsx — a SocriaUX design shared for review, opened by its link
// (components/ux-v0/design/ReviewRoom.tsx; the link is checked by app/api/ux-v0/review/open). Behind the same
// switch as SocriaUX v0 itself; never indexed.

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { socriauxV0On } from '@/lib/ux-v0/switch';
import { ReviewRoom } from '@/components/ux-v0/design/ReviewRoom';

export const metadata: Metadata = { title: 'Design review — SocriaUX', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function ReviewPage({ params }: { params: { token: string } }) {
  if (!socriauxV0On()) notFound();
  return <ReviewRoom token={params.token} />;
}
