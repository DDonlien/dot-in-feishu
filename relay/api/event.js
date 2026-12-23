import {forward} from '../worker/index.mjs';

export const config = { runtime: 'edge' };

export default function handler(request) {
  return forward(request, process.env.FEISHUDOT_SITE);
}
