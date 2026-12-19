// /og/<debate>.png: the debate's "Where people stand" table as a social
// preview image, drawn again on every build.
import type { APIRoute } from 'astro';
import { loadDebateStances, loadDebates, type Debate } from '@bipwatch/data';
import { debateImage } from '../../lib/og.ts';

export function getStaticPaths() {
  return loadDebates().map((debate) => ({ params: { slug: debate.slug }, props: { debate } }));
}

export const GET: APIRoute = async ({ props }) => {
  const d = (props as { debate: Debate }).debate;
  return new Response(await debateImage(d, loadDebateStances(d.slug)), { headers: { 'Content-Type': 'image/png' } });
};
