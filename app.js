// 文件快传 — 普通 Node.js 版，可直接部署到 Simafri
// 入口 app.js，监听 process.env.PORT，数据库读 DATABASE_URL（Postgres）。
const http = require('http');
const crypto = require('crypto');
const { Pool } = require('pg');

const MAX_FILE = 10 * 1024 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
const ABC = '23456789abcdefghjkmnpqrstuvwxyz';
let pool, schemaReady;

function db() {
  if (!pool) {
    const u = process.env.DATABASE_URL;
    if (!u) throw new Error('DATABASE_URL is not set');
    pool = new Pool({
      connectionString: u.replace('sslmode=require', 'sslmode=disable'),
      ssl: process.env.DATABASE_SSL === '1' ? { rejectUnauthorized: false } : false,
    });
  }
  return pool;
}
function ensure() {
  if (!schemaReady) schemaReady = db().query(
    'CREATE TABLE IF NOT EXISTS file_share_files(' +
    'id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,' +
    'mime TEXT NOT NULL, size BIGINT NOT NULL, data BYTEA NOT NULL,' +
    'created_at TIMESTAMPTZ NOT NULL DEFAULT now(), downloads INT NOT NULL DEFAULT 0)');
  return schemaReady;
}
function makeCode() {
  return Array.from(crypto.randomBytes(6), (b) => ABC[b % ABC.length]).join('');
}
function json(res, s, o) {
  res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(o));
}
function html(res, s, b) {
  res.writeHead(s, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(b);
}
function readBody(req, limit) {
  return new Promise((ok, no) => {
    const chunks = []; let total = 0;
    req.on('data', (d) => {
      total += d.length;
      if (total > limit) { no(new Error('too large')); req.destroy(); }
      else chunks.push(d);
    });
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', no);
  });
}

const HOME = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>文件快传</title><style>
body{font-family:system-ui,-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;background:#f6f7f4;color:#1d241f;margin:0;padding:40px 16px 60px}
.wrap{max-width:720px;margin:0 auto}h1{font-size:28px;margin:0 0 6px}.sub{color:#5a665e;margin:0 0 24px}
.usage{background:#fff;border:1px solid #e2e6e0;border-radius:12px;padding:14px 18px;margin-bottom:18px}
.bar{height:8px;background:#e8ece7;border-radius:99px;overflow:hidden;margin-top:10px}.bar i{display:block;height:100%;background:#2f9e5f;width:0}
.drop{border:2px dashed #9fc4e8;background:#eef6fd;border-radius:16px;padding:44px 20px;text-align:center;cursor:pointer}
.drop.over{border-color:#2f7fd0;background:#e2f0fc}.drop b{font-size:18px}.drop span{display:block;color:#5a6b7a;margin-top:6px;font-size:14px}
#msg{margin:14px 2px;min-height:20px}.ok{color:#1e7a45}.err{color:#b3261e}
.item{background:#fff;border:1px solid #e2e6e0;border-radius:12px;padding:14px 18px;margin-bottom:10px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.meta{flex:1;min-width:180px}.name{font-weight:600;word-break:break-all}.info{color:#5a665e;font-size:13px;margin-top:2px}
.item input{flex:1;min-width:200px;padding:8px 10px;border:1px solid #d5dbd4;border-radius:8px;font-size:13px}
button{background:#1d241f;color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;font-size:14px}
button.ghost{background:#fff;color:#1d241f;border:1px solid #d5dbd4}
.empty{color:#8a958d;text-align:center;padding:28px 0}.foot{color:#8a958d;font-size:13px;text-align:center;margin-top:36px}
</style></head><body><div class="wrap">
<h1>📁 文件快传</h1><p class="sub">上传文件，得到一个分享链接，发给别人就能下载。单个文件不超过 10MB。</p>
<div class="usage"><div id="usageText">正在读取用量…</div><div class="bar"><i id="usageBar"></i></div></div>
<div class="drop" id="drop"><b>把文件拖到这里，或者点一下选择文件</b><span>单个文件不超过 10MB</span></div>
<input type="file" id="picker" hidden><div id="msg"></div><div id="list"></div>
<p class="foot">Node.js 版 · 文件存在 Postgres 数据库里，总容量 2GB</p></div><script>
const drop=document.getElementById('drop'),picker=document.getElementById('picker'),msg=document.getElementById('msg');
const fmt=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
drop.onclick=()=>picker.click();
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
drop.ondragleave=()=>drop.classList.remove('over');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');if(e.dataTransfer.files[0])upload(e.dataTransfer.files[0])};
picker.onchange=()=>{if(picker.files[0])upload(picker.files[0]);picker.value=''};
async function upload(file){
 if(file.size>10*1024*1024){msg.className='err';msg.textContent='文件太大了，单个文件不能超过 10MB。';return}
 msg.className='';msg.textContent='正在上传 '+file.name+' …';
 const fd=new FormData();fd.append('file',file);
 try{const r=await fetch('/api/upload',{method:'POST',body:fd});const d=await r.json();
  if(!r.ok)throw new Error(d.error||'上传失败');
  msg.className='ok';msg.textContent='上传成功！分享链接：'+d.url;refresh();
 }catch(e){msg.className='err';msg.textContent=e.message}}
async function refresh(){
 const r=await fetch('/api/files');const d=await r.json();
 document.getElementById('usageText').textContent='已用 '+fmt(d.used)+' / '+fmt(d.total)+'（共 '+d.files.length+' 个文件）';
 document.getElementById('usageBar').style.width=Math.min(100,d.used/d.total*100)+'%';
 const list=document.getElementById('list');
 if(!d.files.length){list.innerHTML='<div class="empty">还没有上传过文件，传一个试试吧。</div>';return}
 list.innerHTML=d.files.map(f=>'<div class="item"><div class="meta"><div class="name">'+esc(f.name)+'</div><div class="info">'+fmt(f.size)+' · 下载 '+f.downloads+' 次</div></div><input readonly value="'+esc(f.url)+'" onclick="this.select()"><button onclick="copyLink(this)">复制链接</button><button class="ghost" onclick="del(\\''+f.code+'\\')">删除</button></div>').join('');}
function copyLink(b){const i=b.parentElement.querySelector('input');i.select();navigator.clipboard.writeText(i.value);b.textContent='已复制';setTimeout(()=>b.textContent='复制链接',1500)}
async function del(code){if(!confirm('确定删除这个文件吗？链接会立刻失效。'))return;await fetch('/api/files/'+code,{method:'DELETE'});refresh()}
refresh();
</` + `script></body></html>`;

async function upload(req, res, origin) {
  await ensure();
  const body = await readBody(req, MAX_FILE + 1048576);
  const form = await new Request(origin + '/api/upload', {
    method: 'POST',
    headers: { 'content-type': req.headers['content-type'] || '' },
    body,
  }).formData();
  const f = form.get('file');
  if (!f || typeof f === 'string') return json(res, 400, { error: '没有收到文件。' });
  if (!f.size) return json(res, 400, { error: '文件是空的。' });
  if (f.size > MAX_FILE) return json(res, 413, { error: '文件太大了，单个文件不能超过 10MB。' });
  const used = await db().query('SELECT COALESCE(SUM(size),0)::bigint AS used FROM file_share_files');
  if (Number(used.rows[0].used) + f.size > MAX_TOTAL)
    return json(res, 413, { error: '总容量 2GB 已用满，先删掉一些旧文件吧。' });
  const data = Buffer.from(await f.arrayBuffer());
  for (let i = 0; i < 5; i++) {
    const c = makeCode();
    try {
      await db().query(
        'INSERT INTO file_share_files(id,code,name,mime,size,data) VALUES($1,$2,$3,$4,$5,$6)',
        [crypto.randomUUID(), c, f.name || '未命名文件',
         f.type || 'application/octet-stream', f.size, data]);
      return json(res, 200, { code: c, url: origin + '/f/' + c });
    } catch (e) { if (e.code !== '23505') throw e; }
  }
  return json(res, 500, { error: '生成分享链接失败，请重试。' });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const origin = (req.headers['x-forwarded-proto'] || 'http') + '://' +
      (req.headers.host || 'localhost');
    if (url.pathname === '/' && req.method === 'GET') return html(res, 200, HOME);
    if (url.pathname === '/api/files' && req.method === 'GET') {
      await ensure();
      const r = await db().query(
        'SELECT code,name,size,downloads FROM file_share_files ORDER BY created_at DESC');
      const files = r.rows.map((x) => ({
        code: x.code, name: x.name, size: Number(x.size),
        downloads: x.downloads, url: origin + '/f/' + x.code,
      }));
      return json(res, 200, {
        files, used: files.reduce((a, f) => a + f.size, 0), total: MAX_TOTAL });
    }
    if (url.pathname === '/api/upload' && req.method === 'POST')
      return await upload(req, res, origin);
    let m = url.pathname.match(/^\/api\/files\/([a-z0-9]+)$/);
    if (m && req.method === 'DELETE') {
      await ensure();
      await db().query('DELETE FROM file_share_files WHERE code=$1', [m[1]]);
      return json(res, 200, { ok: true });
    }
    m = url.pathname.match(/^\/f\/([a-z0-9]+)$/);
    if (m && req.method === 'GET') {
      await ensure();
      const r = await db().query('SELECT name,mime,data FROM file_share_files WHERE code=$1', [m[1]]);
      if (!r.rows.length) return html(res, 404,
        '<!doctype html><meta charset=utf-8><title>文件不存在</title>' +
        '<p style=font-family:system-ui;padding:40px>这个链接不存在，或者文件已经被删除了。</p>');
      await db().query('UPDATE file_share_files SET downloads=downloads+1 WHERE code=$1', [m[1]]);
      const f = r.rows[0];
      res.writeHead(200, {
        'content-type': f.mime,
        'content-length': f.data.length,
        'content-disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
        'cache-control': 'no-store',
      });
      return res.end(f.data);
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: '服务器出错了：' + e.message });
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => console.log('fileshare listening on ' + port));
