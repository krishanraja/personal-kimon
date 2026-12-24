import { requireAuth, byFor } from '../lib/auth.js';
import { readCanon, write, WRITE_ACTIONS } from '../lib/sheet.js';
import { checkMedWrite } from '../public/js/med-catalog.js';
import { medChangeNote } from '../public/js/meds-model.js';
import { sheetFields } from '../public/js/med-log.js';

export default async function handler(req, res) {
  const role = requireAuth(req, res);
  if (!role) return;
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  const { action, payload, by, opId } = req.body || {};
  if (!WRITE_ACTIONS.includes(action)) return res.status(400).json({ ok: false, error: 'unknown action' });
  if (action === 'medication') {
    const bad = checkMedWrite(payload);
    if (bad) return res.status(400).json({ ok: false, error: bad });
  }
  // Kimon can open the full dashboard, so he can do everything the family can.
  // Whatever he adds is always attributed to him.
  const who = byFor(role, by);
  try {
    let change = null;
    if (action === 'medication') {
      // What changed and the whole list after it, written before the list
      // itself. In this order a retry is safe: if the list write failed, the
      // next try works out the same note and its opId stops a second copy; if
      // it went through, nothing is different and no note is written.
      change = medChangeNote(await readCanon(), payload);
      if (change) await write('note', change, who, { opId: opId ? `${opId}:state` : '' });
    }
    const out = await write(action, action === 'medication' ? sheetFields(payload) : payload || {}, who, { opId });
    return res.status(200).json(change ? { ...out, change: true } : out);
  } catch (e) {
    return res.status(502).json({ ok: false, error: e.message, code: e.code || 'SHEET_ERROR' });
  }
}
