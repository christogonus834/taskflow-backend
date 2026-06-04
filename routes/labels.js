/**
 * routes/labels.js — Supabase version, mounted at /api/boards
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth, boardAccess } = require('../middleware/auth');

router.get('/:boardId/labels', auth, boardAccess, async (req, res) => {
  const { data } = await supabase.from('labels').select('*').eq('board_id', req.params.boardId);
  res.json(data || []);
});

router.post('/:boardId/labels', auth, boardAccess, async (req, res) => {
  try {
    const { name, color } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    const { data: label, error } = await supabase.from('labels')
      .insert({ board_id: req.params.boardId, name: name.trim(), color: color || '#94A3B8' }).select().single();
    if (error) throw error;
    res.status(201).json(label);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/:boardId/labels/:labelId', auth, boardAccess, async (req, res) => {
  try {
    const updates = {};
    if (req.body.name  !== undefined) updates.name  = req.body.name.trim();
    if (req.body.color !== undefined) updates.color = req.body.color;
    const { data: label, error } = await supabase.from('labels').update(updates).eq('id', req.params.labelId).select().single();
    if (error) throw error;
    res.json(label);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/:boardId/labels/:labelId', auth, boardAccess, async (req, res) => {
  await supabase.from('labels').delete().eq('id', req.params.labelId);
  res.status(204).end();
});

const standalone = require('express').Router();
standalone.patch('/:id', auth, async (req, res) => {
  const updates = {};
  if (req.body.name  !== undefined) updates.name  = req.body.name.trim();
  if (req.body.color !== undefined) updates.color = req.body.color;
  const { data, error } = await supabase.from('labels').update(updates).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});
standalone.delete('/:id', auth, async (req, res) => {
  await supabase.from('labels').delete().eq('id', req.params.id);
  res.status(204).end();
});

module.exports = router;
module.exports.standalone = standalone;
