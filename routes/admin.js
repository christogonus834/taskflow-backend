/**
 * routes/admin.js — Supabase version
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth, adminOnly } = require('../middleware/auth');

const safe = (u) => { const { password_hash, ...r } = u; return { ...r, firstName: r.first_name, lastName: r.last_name, avatarColor: r.avatar_color }; };

router.use(auth, adminOnly);

router.get('/stats', async (_req, res) => {
  const [users, boards, cards, comments] = await Promise.all([
    supabase.from('users').select('*', { count: 'exact', head: true }),
    supabase.from('boards').select('*', { count: 'exact', head: true }),
    supabase.from('cards').select('*', { count: 'exact', head: true }),
    supabase.from('comments').select('*', { count: 'exact', head: true }),
  ]);
  res.json({ users: users.count, boards: boards.count, cards: cards.count, comments: comments.count });
});

router.get('/users', async (_req, res) => {
  const { data } = await supabase.from('users').select('*').order('created_at');
  res.json((data || []).map(safe));
});

router.patch('/users/:id/role', async (req, res) => {
  const { data, error } = await supabase.from('users').update({ role: req.body.role }).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(safe(data));
});

router.delete('/users/:id', async (req, res) => {
  await supabase.from('users').delete().eq('id', req.params.id);
  res.status(204).end();
});

router.get('/boards', async (_req, res) => {
  const { data } = await supabase.from('boards').select('*').order('created_at', { ascending: false });
  const enriched = await Promise.all((data || []).map(async b => {
    const [{ count: memberCount }, { count: cardCount }] = await Promise.all([
      supabase.from('board_members').select('*', { count: 'exact', head: true }).eq('board_id', b.id),
      supabase.from('cards').select('*', { count: 'exact', head: true }).eq('board_id', b.id),
    ]);
    return { ...b, memberCount, cardCount };
  }));
  res.json(enriched);
});

router.delete('/boards/:id', async (req, res) => {
  await supabase.from('boards').delete().eq('id', req.params.id);
  res.status(204).end();
});

module.exports = router;

/* GET /api/admin/audit-log */
router.get('/audit-log', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const { data } = await supabase
      .from('activity')
      .select('*, users(first_name,last_name,avatar_color)')
      .order('created_at', { ascending: false })
      .limit(limit);
    const mapped = (data || []).map(a => ({
      ...a,
      description: formatAction(a.action, a.meta),
      user: a.users ? {
        firstName: a.users.first_name,
        lastName:  a.users.last_name,
        avatarColor: a.users.avatar_color,
      } : null,
    }));
    res.json(mapped);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/admin/settings */
router.get('/settings', (_req, res) => {
  res.json({ allowRegistration: true, maxBoardsPerUser: 50, maintenanceMode: false });
});

/* PATCH /api/admin/settings */
router.patch('/settings', (req, res) => {
  res.json({ allowRegistration: true, maxBoardsPerUser: 50, maintenanceMode: false, ...req.body });
});

function formatAction(action, meta = {}) {
  const map = {
    created_board:  `created board "${meta.name || ''}"`,
    created_column: `created column "${meta.title || ''}"`,
    created_card:   `created card "${meta.title || ''}"`,
    updated_card:   `updated card "${meta.title || ''}"`,
    moved_card:     `moved card "${meta.title || ''}"`,
    commented:      `commented: "${meta.text || ''}"`,
  };
  return map[action] || action;
}
