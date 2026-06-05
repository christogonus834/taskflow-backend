/**
 * TaskFlow Backend — server.js (Supabase edition)
 * Run: node server.js  |  npm start  |  npm run dev
 */

require('dotenv').config();
const express    = require('express');
const http       = require('http');
const cors       = require('cors');
const { Server } = require('socket.io');

const app    = express();
const server = http.createServer(app);

/* ── CORS ────────────────────────────────────────── */
const corsOptions = {
  origin: (origin, cb) => cb(null, true),
  credentials: true,
  methods: ['GET','POST','PATCH','PUT','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
};

/* ── Socket.IO ──────────────────────────────────── */
const io = new Server(server, { cors: corsOptions });
app.set('io', io);
require('./socket')(io);

/* ── Middleware ─────────────────────────────────── */
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

/* ── Routes ─────────────────────────────────────── */
const { auth } = require('./middleware/auth');
const supabase  = require('./supabase');

app.use('/api/auth',          require('./routes/auth'));
app.use('/api/boards',        require('./routes/boards'));
app.use('/api/boards',        require('./routes/columns'));
app.use('/api/boards',        require('./routes/labels'));
app.use('/api/labels',        require('./routes/labels').standalone);
app.use('/api/columns',       require('./routes/cards'));
app.use('/api/cards',         require('./routes/cardActions'));
app.use('/api/cards',         require('./routes/comments').cardRouter);
app.use('/api/comments',      require('./routes/comments'));
app.use('/api/checklists',    require('./routes/checklists'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/users',         require('./routes/users'));
app.use('/api/admin',         require('./routes/admin'));
app.use('/api/ai',            require('./routes/ai'));
app.use('/api/upload',         require('./routes/upload'));

/* ── Checklist item patch / delete ─────────────── */
app.patch('/api/checklist-items/:itemId', auth, async (req, res) => {
  try {
    const updates = {};
    if (req.body.text !== undefined) updates.text = req.body.text;
    if (req.body.done !== undefined) updates.done = req.body.done;
    const { data, error } = await supabase
      .from('checklist_items').update(updates).eq('id', req.params.itemId).select().single();
    if (error) throw error;
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete('/api/checklist-items/:itemId', auth, async (req, res) => {
  await supabase.from('checklist_items').delete().eq('id', req.params.itemId);
  res.status(204).end();
});

/* ── Attachment delete ──────────────────────────── */
app.delete('/api/attachments/:id', auth, async (req, res) => {
  await supabase.from('attachments').delete().eq('id', req.params.id);
  res.status(204).end();
});

/* ── Health check ───────────────────────────────── */
app.get('/api/health', async (_req, res) => {
  const { error } = await supabase.from('users').select('id').limit(1);
  res.json({ ok: !error, supabase: error ? 'error' : 'connected', ts: Date.now() });
});

/* ── 404 ─────────────────────────────────────────── */
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

/* ── Global error handler ───────────────────────── */
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀  TaskFlow API  →  http://localhost:${PORT}`);
  console.log(`    Health check  →  http://localhost:${PORT}/api/health\n`);
});