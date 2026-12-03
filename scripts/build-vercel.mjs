import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { isIP } from 'node:net';

function backendOrigin(value) {
  const message = 'Configure PODLAB_BACKEND_ORIGIN na Vercel com a origem HTTPS pública da API do PodLab.';
  const url = URL.parse(value || '');
  if (!url || url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash || !url.hostname.includes('.') ||
      isIP(url.hostname) || url.hostname.endsWith('.localhost')) {
    throw new Error(message);
  }
  return url.origin;
}

const origin = backendOrigin(process.env.PODLAB_BACKEND_ORIGIN);
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });

const output = '.vercel/output';
mkdirSync(output, { recursive: true });
cpSync('frontend/dist', output + '/static', { recursive: true });
writeFileSync(output + '/config.json', JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api(/.*)?$', dest: origin + '/api$1' },
    { handle: 'filesystem' },
    { src: '^/.*$', dest: '/index.html' },
  ],
}, null, 2) + '\n');
