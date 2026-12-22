// /og/<debate>.png: the debate's half-circle chart as a social preview
// image, drawn again on every build.
import { standing } from '../../lib/debates.ts';
import type { APIRoute } from 'astro';
import { loadDebateReaders, loadDebateStances, loadDebates, loadKnownBefore, type Debate } from '@bipwatch/data';
import { debateGlanceImage } from '../../lib/og.ts';

export function getStaticPaths() {
  return loadDebates().map((debate) => ({ params: { slug: debate.slug }, props: { debate } }));
}

export const GET: APIRoute = async ({ props }) => {
  const d = (props as { debate: Debate }).debate;
  return new Response(await debateGlanceImage(d, standing(d, loadDebateStances(d.slug)), d.public_sentiment ? loadDebateReaders(d.slug) : [], loadKnownBefore(d.slug)), { headers: { 'Content-Type': 'image/png' } });
};
