/**
 * routes/users.js — Supabase version
 */

const router   = require('express').Router();
const bcrypt   = require('bcryptjs');
const supabase = require('../supabase');
const { auth, adminOnly } = require('../middleware/auth');

const safe = (u) => {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return { id: rest.id, firstName: rest.first_name, lastName: rest.last_name, email: rest.email,
    role: rest.role, avatarColor: rest.avatar_color, avatarUrl: rest.avatar_url, bio: rest.bio, createdAt: rest.created_at };
};

router.get('/', auth, adminOnly, async (_req, res) => {
  const { data } = await supabase.from('users').select('*').order('created_at');
  res.json((data || []).map(safe));
});

router.get('/search', auth, async (req, res) => {
  const q = req.query.q || '';
  const { data } = await supabase.from('users').select('*')
    .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`).limit(10);
  res.json((data || []).map(safe));
});

router.get('/:id', auth, async (req, res) => {
  const { data } = await supabase.from('users').select('*').eq('id', req.params.id).single();
  if (!data) return res.status(404).json({ error: 'User not found' });
  res.json(safe(data));
});

router.patch('/:id', auth, async (req, res) => {
  try {
    if (req.user.id !== req.params.id && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Forbidden' });

    const { data: user } = await supabase.from('users').select('*').eq('id', req.params.id).single();
    if (!user) return res.status(404).json({ error: 'User not found' });

    const updates = {};
    if (req.body.firstName   !== undefined) updates.first_name   = req.body.firstName.trim();
    if (req.body.lastName    !== undefined) updates.last_name    = req.body.lastName.trim();
    if (req.body.bio         !== undefined) updates.bio          = req.body.bio;
    if (req.body.avatarColor !== undefined) updates.avatar_color = req.body.avatarColor;

    if (req.body.password) {
      if (req.body.currentPassword) {
        const ok = await bcrypt.compare(req.body.currentPassword, user.password_hash);
        if (!ok) return res.status(400).json({ error: 'Current password incorrect' });
      }
      updates.password_hash = await bcrypt.hash(req.body.password, 10);
    }

    const { data: updated, error } = await supabase.from('users').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;
    res.json(safe(updated));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/:id/role', auth, adminOnly, async (req, res) => {
  const { data, error } = await supabase.from('users').update({ role: req.body.role }).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(safe(data));
});

router.delete('/:id', auth, async (req, res) => {
  if (req.user.id !== req.params.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
  await supabase.from('users').delete().eq('id', req.params.id);
  res.status(204).end();
});

router.get('/:id/activity', auth, async (req, res) => {
  const limit = parseInt(req.query.limit) || 30;
  const { data } = await supabase.from('activity').select('*').eq('user_id', req.params.id).order('created_at', { ascending: false }).limit(limit);
  res.json(data || []);
});

module.exports = router;
