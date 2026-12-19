// /og.png: the social preview image for pages without their own.
import type { APIRoute } from 'astro';
import { siteImage } from '../lib/og.ts';

export const GET: APIRoute = async () => new Response(await siteImage(), { headers: { 'Content-Type': 'image/png' } });
