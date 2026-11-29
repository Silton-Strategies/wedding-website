// A stand-in for GitHub on 127.0.0.1, so the deploy checks are tested with no network. It answers the two
// questions scripts/check-config.mjs asks without signing in: Git's "list this repository" and the API's
// "describe this repository". Set what it says for each repository, by owner/name, in `answers`:
//   { git: 'public' | 'private' | 'signed-in' | 'down', api: status | { status, body, headers } | () => either }
// 'signed-in' lists the branches only to a request that signs in, as GitHub does for a private repository.
// A repository with no answer is private, as GitHub treats one it won't show to a stranger.
import { createServer } from 'node:http';

const pkt = (s) => (Buffer.byteLength(s) + 4).toString(16).padStart(4, '0') + s;

export async function githubStub() {
  const answers = new Map();
  const asked = { git: 0, api: 0 };
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://stub');
    const git = /^\/(.+?)\.git\/info\/refs$/.exec(pathname);
    const api = /^\/repos\/(.+)$/.exec(pathname);
    const a = answers.get(git?.[1] ?? api?.[1]) ?? {};
    if (git) {
      asked.git += 1;
      const as = a.git === 'signed-in' ? (req.headers.authorization ? 'public' : 'private') : (a.git ?? 'private');
      // What GitHub's git server sends a stranger: the branch list for a public repository, a request to
      // sign in for a private one.
      if (as === 'public') {
        const refs = pkt('# service=git-upload-pack\n') + '0000' + pkt(`${'1'.repeat(40)} refs/heads/main\0side-band-64k\n`) + '0000';
        return res.writeHead(200, { 'content-type': 'application/x-git-upload-pack-advertisement' }).end(refs);
      }
      if (as === 'private') return res.writeHead(401, { 'www-authenticate': 'Basic realm="GitHub"' }).end();
      return res.writeHead(503).end();
    }
    asked.api += 1;
    const r = typeof a.api === 'function' ? a.api() : (a.api ?? 404);
    const { status, body = {}, headers = {} } = typeof r === 'number' ? { status: r } : r;
    res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { answers, asked, env: { GITHUB_API_URL: base, GITHUB_GIT_URL: base }, close: () => server.close() };
}
