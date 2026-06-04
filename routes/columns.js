/**
 * routes/columns.js — Supabase version, mounted at /api/boards
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth, boardAccess } = require('../middleware/auth');

router.get('/:boardId/columns', auth, boardAccess, async (req, res) => {
  const { data } = await supabase.from('columns').select('*').eq('board_id', req.params.boardId).order('position');
  res.json(data || []);
});

router.post('/:boardId/columns', auth, boardAccess, async (req, res) => {
  try {
    const { title, color = '#94A3B8' } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });

    const { count } = await supabase.from('columns').select('*', { count: 'exact', head: true }).eq('board_id', req.params.boardId);
    const { data: col, error } = await supabase.from('columns')
      .insert({ board_id: req.params.boardId, title: title.trim(), color, position: count || 0 })
      .select().single();
    if (error) throw error;

    await supabase.from('activity').insert({ board_id: req.params.boardId, user_id: req.user.id, action: 'created_column', meta: { title } });
    req.app.get('io')?.to(`board:${req.params.boardId}`).emit('column:created', col);
    res.status(201).json(col);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/:boardId/columns/:colId', auth, boardAccess, async (req, res) => {
  try {
    const updates = {};
    if (req.body.title !== undefined) updates.title = req.body.title.trim();
    if (req.body.color !== undefined) updates.color = req.body.color;
    const { data: col, error } = await supabase.from('columns').update(updates).eq('id', req.params.colId).select().single();
    if (error) throw error;
    req.app.get('io')?.to(`board:${req.params.boardId}`).emit('column:updated', col);
    res.json(col);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:boardId/columns/:colId', auth, boardAccess, async (req, res) => {
  try {
    await supabase.from('columns').delete().eq('id', req.params.colId);
    req.app.get('io')?.to(`board:${req.params.boardId}`).emit('column:deleted', { colId: req.params.colId });
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/:boardId/columns/reorder', auth, boardAccess, async (req, res) => {
  try {
    const { order } = req.body;
    if (!Array.isArray(order)) return res.status(400).json({ error: 'order must be an array' });
    await Promise.all(order.map((colId, i) =>
      supabase.from('columns').update({ position: i }).eq('id', colId)
    ));
    req.app.get('io')?.to(`board:${req.params.boardId}`).emit('columns:reordered', { order });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
