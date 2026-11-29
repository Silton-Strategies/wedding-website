import type { APIRoute } from 'astro';
import { endSession } from '../lib/auth';

export const POST: APIRoute = ({ cookies, url, redirect }) => {
  endSession(cookies, url);
  return redirect('/');
};
