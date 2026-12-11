// Local stand-in for the deployed web app: runs the REAL Code.gs against the fake Google services.
// Used only by the browser integration tests. Not for deployment. Usage: node mockServer.mjs [port]
import http from 'node:http';
import { loadScript } from './fakeGoogle.mjs';

const port = Number(process.argv[2] || 8799);
let h;
function fresh() {
  h = loadScript();
  h.setClock(new Date().toISOString());
  h.setup();
}
fresh();

const json = (res, obj, status = 200) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    try {
      if (url.pathname === '/__reset') { fresh(); return json(res, { ok: true }); }
      if (url.pathname === '/__rows') {
        const tab = url.searchParams.get('tab');
        const cols = tab.includes('Contacts') ? h.schema.CONTACT_COLUMNS : h.schema.RESPONSE_COLUMNS;
        return json(res, { cols, rows: h.sheet(tab).dataRows(cols.length) });
      }
      if (url.pathname === '/__prop') { h.props.set(url.searchParams.get('k'), url.searchParams.get('v')); return json(res, { ok: true }); }
      if (url.pathname === '/exec' && req.method === 'POST') {
        h.setClock(new Date().toISOString());
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(h.post(body)));
      }
      if (url.pathname === '/exec') return json(res, h.get(Object.fromEntries(url.searchParams)));
      json(res, { error: 'not found' }, 404);
    } catch (e) {
      json(res, { error: String(e) }, 500);
    }
  });
}).listen(port, '127.0.0.1', () => console.log('mock apps script on', port));
