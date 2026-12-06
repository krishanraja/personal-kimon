// Which version of the app is live: the commit this deployment was built
// from. An open app compares it with the version it loaded and reloads
// itself at a safe moment (public/js/fresh.js). Nothing private: the
// repository is public. Locally there is no commit, so nothing reloads.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ ok: true, version: process.env.VERCEL_GIT_COMMIT_SHA || process.env.BESIDE_VERSION || 'dev' });
}
