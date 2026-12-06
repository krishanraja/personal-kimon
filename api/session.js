import { isAuthed } from '../lib/auth.js';
import { aiProvider } from '../lib/ai.js';
import { roster } from '../lib/people.js';

export default function handler(req, res) {
  let role = false;
  try { role = isAuthed(req); } catch { /* SESSION_SECRET missing */ }
  if (!role) return res.status(401).json({ ok: false, authed: false });
  return res.status(200).json({
    ok: true, authed: true, role,
    sheetConfigured: Boolean(process.env.SHEET_API_SECRET),
    ai: aiProvider(req) || 'none',
    people: roster(),
    // Where Kimon forwards emails (the n8n workflow "Beside: documents Kimon
    // forwards"). A server setting, never in this public repository.
    inboxAddress: role === 'kimon' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.BESIDE_INBOX_ADDRESS || '') ? process.env.BESIDE_INBOX_ADDRESS : '',
  });
}
