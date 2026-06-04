/**
 * routes/notifications.js — Supabase version
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');

router.get('/', auth, async (req, res) => {
  const { data } = await supabase.from('notifications').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(50);
  res.json(data || []);
});

router.patch('/:id/read', auth, async (req, res) => {
  const { data, error } = await supabase.from('notifications').update({ read: true }).eq('id', req.params.id).eq('user_id', req.user.id).select().single();
  if (error || !data) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});

router.post('/mark-all-read', auth, async (req, res) => {
  await supabase.from('notifications').update({ read: true }).eq('user_id', req.user.id).eq('read', false);
  res.json({ ok: true });
});

router.delete('/:id', auth, async (req, res) => {
  await supabase.from('notifications').delete().eq('id', req.params.id).eq('user_id', req.user.id);
  res.status(204).end();
});

router.get('/settings', auth, (_req, res) => res.json({ email: true, push: true, mentions: true, cardUpdates: true, boardActivity: false }));
router.patch('/settings', auth, (req, res) => res.json({ email: true, push: true, mentions: true, cardUpdates: true, boardActivity: false, ...req.body }));

module.exports = router;
