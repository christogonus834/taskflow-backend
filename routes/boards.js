/**
 * routes/boards.js — Supabase version
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth, boardAccess, safeUser: su } = require('../middleware/auth');

const mapUser = (u) => u ? {
  id: u.id, firstName: u.first_name, lastName: u.last_name,
  email: u.email, avatarColor: u.avatar_color, avatarUrl: u.avatar_url, role: u.role,
} : null;

const mapBoard = (b) => b ? {
  ...b,
  backgroundType:  b.background_type,
  backgroundValue: b.background_value,
} : null;

/* GET /api/boards */
router.get('/', auth, async (req, res) => {
  try {
    let boardIds = [];
    if (req.user.role === 'admin') {
      const { data } = await supabase.from('boards').select('id');
      boardIds = (data || []).map(b => b.id);
    } else {
      const { data } = await supabase.from('board_members').select('board_id').eq('user_id', req.user.id);
      boardIds = (data || []).map(m => m.board_id);
    }

    if (!boardIds.length) return res.json([]);

    const { data: boards } = await supabase
      .from('boards').select('*').in('id', boardIds).order('updated_at', { ascending: false });

    // Enrich with counts
    const enriched = await Promise.all((boards || []).map(async (b) => {
      const [{ count: memberCount }, { count: cardCount }] = await Promise.all([
        supabase.from('board_members').select('*', { count: 'exact', head: true }).eq('board_id', b.id),
        supabase.from('cards').select('*', { count: 'exact', head: true }).eq('board_id', b.id),
      ]);
      return { ...b, memberCount, cardCount };
    }));

    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/boards */
router.post('/', auth, async (req, res) => {
  try {
    const { name, description, emoji, color } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });

    const { data: board, error } = await supabase.from('boards').insert({
      name: name.trim(), description: description || '',
      emoji: emoji || '📋', color: color || '#2563EB', owner_id: req.user.id,
    }).select().single();
    if (error) throw error;

    // Add creator as admin member
    await supabase.from('board_members').insert({ board_id: board.id, user_id: req.user.id, role: 'admin' });

    // Default columns
    await supabase.from('columns').insert([
      { board_id: board.id, title: 'To Do',       color: '#94A3B8', position: 0 },
      { board_id: board.id, title: 'In Progress',  color: '#2563EB', position: 1 },
      { board_id: board.id, title: 'Done',         color: '#10B981', position: 2 },
    ]);

    await supabase.from('activity').insert({ board_id: board.id, user_id: req.user.id, action: 'created_board', meta: { name } });
    req.app.get('io')?.to(`board:${board.id}`).emit('board:updated', board);
    res.status(201).json(board);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/boards/:id */
router.get('/:id', auth, boardAccess, async (req, res) => {
  try {
    const [{ data: columns }, { data: members }] = await Promise.all([
      supabase.from('columns').select('*').eq('board_id', req.params.id).order('position'),
      supabase.from('board_members').select('*, users(*)').eq('board_id', req.params.id),
    ]);
    const enrichedMembers = (members || []).map(m => ({ ...m, user: mapUser(m.users) }));
    res.json({ ...req.board, columns: columns || [], members: enrichedMembers });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* PATCH /api/boards/:id */
router.patch('/:id', auth, boardAccess, async (req, res) => {
  try {
    if (req.boardRole !== 'admin' && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Board admin only' });

    const updates = {};
    if (req.body.name            !== undefined) updates.name             = req.body.name.trim();
    if (req.body.description     !== undefined) updates.description      = req.body.description;
    if (req.body.emoji           !== undefined) updates.emoji            = req.body.emoji;
    if (req.body.color           !== undefined) updates.color            = req.body.color;
    if (req.body.backgroundType  !== undefined) updates.background_type  = req.body.backgroundType;
    if (req.body.backgroundValue !== undefined) updates.background_value = req.body.backgroundValue;

    const { data: board, error } = await supabase
      .from('boards').update(updates).eq('id', req.params.id).select().single();
    if (error) throw error;

    req.app.get('io')?.to(`board:${board.id}`).emit('board:updated', board);
    res.json(board);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/boards/:id */
router.delete('/:id', auth, boardAccess, async (req, res) => {
  try {
    if (req.boardRole !== 'admin' && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Board admin only' });
    // Cascades handle cleanup via FK constraints
    await supabase.from('boards').delete().eq('id', req.params.id);
    req.app.get('io')?.emit('board:deleted', { boardId: req.params.id });
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/boards/:id/members */
router.get('/:id/members', auth, boardAccess, async (req, res) => {
  try {
    const { data } = await supabase
      .from('board_members').select('*, users(*)').eq('board_id', req.params.id);
    res.json((data || []).map(m => ({ ...m, user: mapUser(m.users) })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/boards/:id/members */
router.post('/:id/members', auth, boardAccess, async (req, res) => {
  try {
    if (req.boardRole !== 'admin' && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Board admin only' });

    const { userId, role = 'member' } = req.body;
    const { data: user } = await supabase.from('users').select('*').eq('id', userId).single();
    if (!user) return res.status(404).json({ error: 'User not found' });

    await supabase.from('board_members').upsert({ board_id: req.params.id, user_id: userId, role });

    // Notify
    await supabase.from('notifications').insert({
      user_id: userId, title: 'Added to board',
      body: `You were added to "${req.board.name}"`,
      link: `/pages/board.html?id=${req.params.id}`,
    });
    req.app.get('io')?.to(`user:${userId}`).emit('notification:new');
    req.app.get('io')?.to(`board:${req.params.id}`).emit('board:memberAdded', { userId, role });

    res.status(201).json({ boardId: req.params.id, userId, role, user: mapUser(user) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/boards/:id/members/:userId */
router.delete('/:id/members/:userId', auth, boardAccess, async (req, res) => {
  try {
    if (req.boardRole !== 'admin' && req.user.role !== 'admin' && req.user.id !== req.params.userId)
      return res.status(403).json({ error: 'Forbidden' });
    await supabase.from('board_members').delete().eq('board_id', req.params.id).eq('user_id', req.params.userId);
    req.app.get('io')?.to(`board:${req.params.id}`).emit('board:memberRemoved', { userId: req.params.userId });
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/boards/:boardId/activity */
router.get('/:boardId/activity', auth, boardAccess, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 30;
    const { data } = await supabase.from('activity')
      .select('*, users(first_name,last_name,avatar_color,avatar_url)')
      .eq('board_id', req.params.boardId)
      .order('created_at', { ascending: false }).limit(limit);

    const ACTION_MAP = {
      created_board:  (m) => `created board "${m.name || ''}"`,
      created_column: (m) => `created column "${m.title || ''}"`,
      created_card:   (m) => `created card "${m.title || ''}"`,
      updated_card:   (m) => `updated card "${m.title || ''}"`,
      moved_card:     (m) => `moved card "${m.title || ''}"`,
      commented:      (m) => `commented: "${m.text || ''}"`,
    };
    const mapped = (data || []).map(a => ({
      ...a,
      description: (ACTION_MAP[a.action] || ((m) => a.action))(a.meta || {}),
      user: a.users ? { firstName: a.users.first_name, lastName: a.users.last_name,
        avatarColor: a.users.avatar_color, avatarUrl: a.users.avatar_url } : null,
    }));
    res.json(mapped);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;

/* GET /api/boards/:boardId/archived-cards */
router.get('/:boardId/archived-cards', auth, boardAccess, async (req, res) => {
  try {
    const { data } = await supabase
      .from('cards')
      .select('*, columns(title)')
      .eq('board_id', req.params.boardId)
      .eq('archived', true)
      .order('updated_at', { ascending: false });

    const mapped = (data || []).map(c => ({
      ...c,
      columnName: c.columns?.title || '',
    }));
    res.json(mapped);
  } catch (err) { res.status(500).json({ error: err.message }); }
});
