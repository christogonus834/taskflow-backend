/**
 * routes/auth.js — Supabase version
 */

const router    = require('express').Router();
const bcrypt    = require('bcryptjs');
const jwt       = require('jsonwebtoken');
const supabase  = require('../supabase');
const { auth, SECRET } = require('../middleware/auth');

const sign = (id) => jwt.sign({ id }, SECRET, { expiresIn: '7d' });

const AVATAR_COLORS = [
  '#2563EB','#8B5CF6','#10B981','#F59E0B','#EF4444',
  '#EC4899','#14B8A6','#F97316','#6366F1','#84CC16',
];

const safe = (u) => {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  // camelCase for frontend
  return {
    id: rest.id, firstName: rest.first_name, lastName: rest.last_name,
    email: rest.email, role: rest.role, avatarColor: rest.avatar_color,
    avatarUrl: rest.avatar_url, bio: rest.bio, createdAt: rest.created_at,
  };
};

/* POST /api/auth/register */
router.post('/register', async (req, res) => {
  try {
    const { firstName, lastName, email, password } = req.body;
    if (!firstName || !email || !password)
      return res.status(400).json({ error: 'firstName, email and password are required' });

    const { data: existing } = await supabase
      .from('users').select('id').eq('email', email.toLowerCase().trim()).single();
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const password_hash = await bcrypt.hash(password, 10);
    const avatar_color  = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];

    const { data: user, error } = await supabase.from('users').insert({
      first_name: firstName.trim(), last_name: (lastName || '').trim(),
      email: email.toLowerCase().trim(), password_hash, role: 'member',
      avatar_color, bio: '',
    }).select().single();

    if (error) throw error;
    const token = sign(user.id);
    res.status(201).json({ token, user: safe(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* POST /api/auth/login */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const { data: user } = await supabase
      .from('users').select('*').eq('email', email?.toLowerCase()?.trim()).single();
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const token = sign(user.id);
    res.json({ token, user: safe(user) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* POST /api/auth/logout */
router.post('/logout', auth, (_req, res) => res.json({ ok: true }));

/* GET /api/auth/me */
router.get('/me', auth, async (req, res) => {
  const { data: user } = await supabase.from('users').select('*').eq('id', req.user.id).single();
  res.json(safe(user));
});

/* POST /api/auth/refresh */
router.post('/refresh', auth, (req, res) => res.json({ token: sign(req.user.id) }));

/* POST /api/auth/forgot-password */
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body;
  const { data: user } = await supabase.from('users').select('id').eq('email', email?.toLowerCase()?.trim()).single();
  if (user) {
    const resetToken = jwt.sign({ id: user.id, reset: true }, SECRET, { expiresIn: '1h' });
    console.log(`[Password Reset] token for ${email}: ${resetToken}`);
  }
  res.json({ ok: true, message: 'If that email exists, a reset link has been sent.' });
});

/* POST /api/auth/reset-password */
router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;
    const payload = jwt.verify(token, SECRET);
    if (!payload.reset) return res.status(400).json({ error: 'Invalid reset token' });
    const password_hash = await bcrypt.hash(password, 10);
    await supabase.from('users').update({ password_hash }).eq('id', payload.id);
    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'Invalid or expired token' });
  }
});

module.exports = router;
