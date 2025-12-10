require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const fetch = global.fetch || require('node-fetch');

const BOT_TOKEN = process.env.BOT_TOKEN; // обязательная
const PORT = process.env.PORT || 3000;
if(!BOT_TOKEN) { console.error('SET BOT_TOKEN in .env'); process.exit(1); }

const db = new Database(process.env.DB_FILE || './stars.db');
initDb();

const app = express();
app.use(bodyParser.json());
app.use(express.static('public'));

// ---------- helpers ----------
function sha256hex(s){ return crypto.createHash('sha256').update(s).digest('hex'); }
function hmacSha256Hex(key,data){ return crypto.createHmac('sha256', key).update(data).digest('hex'); }

function makeSession(user){
  const expiry = Date.now() + 1000*60*60*24*7;
  const payload = `${user.id}:${expiry}`;
  const sig = hmacSha256Hex(BOT_TOKEN, payload);
  const token = Buffer.from(payload + ':' + sig).toString('base64url');
  return token;
}
function verifySession(token){
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split(':');
    if(parts.length !== 3) return null;
    const [id, expiry, sig] = parts;
    if(Number(expiry) < Date.now()) return null;
    const expected = hmacSha256Hex(BOT_TOKEN, `${id}:${expiry}`);
    if(!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
    const row = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(id);
    return row || null;
  } catch(e){ return null; }
}

function initDb(){
  db.prepare(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tg_id TEXT UNIQUE,
      username TEXT,
      first_name TEXT,
      last_name TEXT,
      balance INTEGER DEFAULT 0
    )`).run();

  db.prepare(`
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_tg TEXT,
      to_tg TEXT,
      amount INTEGER,
      created_at INTEGER
    )`).run();
}

// ---------- verify initData ----------
function verifyInitData(initData){
  const parts = initData.split('\n').map(x=>x.trim()).filter(Boolean);
  const obj = {};
  parts.forEach(p=>{
    const eq = p.indexOf('=');
    if(eq>0){
      const k = p.slice(0,eq);
      const v = p.slice(eq+1);
      obj[k]=v;
    }
  });
  const hash = obj.hash;
  if(!hash) return null;

  const kv = [];
  Object.keys(obj).filter(k=>k!=='hash').sort().forEach(k=>{
    kv.push(`${k}=${obj[k]}`);
  });
  const dataCheckString = kv.join('\n');

  const secretKey = crypto.createHash('sha256').update(BOT_TOKEN).digest();
  const hmac = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if(hmac !== hash) return null;

  const userStr = obj.user || null;
  let user = null;
  if(userStr){
    try { user = JSON.parse(decodeURIComponent(userStr)); } catch(e){ try{ user = JSON.parse(userStr); }catch(e){ user=null; } }
  }
  return user;
}

// ---------- API ----------
app.post('/api/verify', (req,res)=>{
  const { initData } = req.body;
  if(!initData) return res.status(400).json({ error:'no initData' });

  const user = verifyInitData(initData);
  if(!user) return res.status(400).json({ error:'invalid initDataHash' });

  const exists = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(String(user.id));
  if(!exists){
    db.prepare('INSERT INTO users (tg_id, username, first_name, last_name, balance) VALUES (?, ?, ?, ?, ?)')
      .run(String(user.id), user.username || null, user.first_name || null, user.last_name || null, 0);
  } else {
    db.prepare('UPDATE users SET username=?, first_name=?, last_name=? WHERE tg_id=?')
      .run(user.username||null, user.first_name||null, user.last_name||null, String(user.id));
  }

  const session = makeSession(user);
  const dbUser = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(String(user.id));
  res.json({ ok:true, session, user: { id: user.id, username: user.username, first_name: user.first_name, last_name: user.last_name }, balance: dbUser.balance });
});

app.get('/api/balance', (req,res)=>{
  const auth = req.headers['authorization'];
  if(!auth) return res.status(401).json({ error:'no auth' });
  const token = auth.split(' ')[1];
  const user = verifySession(token);
  if(!user) return res.status(401).json({ error:'invalid session' });
  res.json({ balance: user.balance });
});

app.post('/api/buy', (req,res)=>{
  const auth = req.headers['authorization'];
  if(!auth) return res.status(401).json({ error:'no auth' });
  const token = auth.split(' ')[1];
  const user = verifySession(token);
  if(!user) return res.status(401).json({ error:'invalid session' });

  const count = Number(req.body.count) || 0;
  if(count <= 0) return res.status(400).json({ error:'bad count' });

  db.prepare('UPDATE users SET balance = balance + ? WHERE tg_id = ?').run(count, user.tg_id);
  const newRow = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(user.tg_id);
  res.json({ ok:true, balance: newRow.balance });
});

app.post('/api/transfer', async (req,res)=>{
  const auth = req.headers['authorization'];
  if(!auth) return res.status(401).json({ error:'no auth' });
  const token = auth.split(' ')[1];
  const user = verifySession(token);
  if(!user) return res.status(401).json({ error:'invalid session' });

  const to = String(req.body.to || '').trim();
  const amount = Number(req.body.amount || 0);
  if(!to || amount <= 0) return res.status(400).json({ error:'bad transfer args' });

  const fromRow = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(user.tg_id);
  if(fromRow.balance < amount) return res.status(400).json({ error:'insufficient balance' });

  let toRow = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(to);
  if(!toRow){
    db.prepare('INSERT INTO users (tg_id, username, first_name, last_name, balance) VALUES (?, ?, ?, ?, ?)')
      .run(to, null, null, null, 0);
    toRow = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(to);
  }

  const stmt = db.prepare('INSERT INTO transfers (from_tg, to_tg, amount, created_at) VALUES (?, ?, ?, ?)');
  stmt.run(user.tg_id, to, amount, Date.now());
  db.prepare('UPDATE users SET balance = balance - ? WHERE tg_id = ?').run(amount, user.tg_id);
  db.prepare('UPDATE users SET balance = balance + ? WHERE tg_id = ?').run(amount, to);

  const newFrom = db.prepare('SELECT * FROM users WHERE tg_id = ?').get(user.tg_id);

  try {
    const text = `Тебе передали ${amount} ⭐ от пользователя ${user.username ? '@'+user.username : user.first_name || 'пользователь' }`;
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ chat_id: Number(to), text })
    });
  } catch(e){
    console.warn('notify failed', e);
  }

  res.json({ ok:true, balance: newFrom.balance });
});

app.listen(PORT, ()=> console.log('Server listening on', PORT));
