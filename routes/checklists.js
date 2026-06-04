/**
 * routes/checklists.js — Supabase version, mounted at /api/checklists
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');

router.delete('/:id', auth, async (req, res) => {
  await supabase.from('checklists').delete().eq('id', req.params.id);
  res.status(204).end();
});

router.post('/:id/items', auth, async (req, res) => {
  try {
    const { text } = req.body;
    const { data: item, error } = await supabase.from('checklist_items')
      .insert({ checklist_id: req.params.id, text: text || '', done: false }).select().single();
    if (error) throw error;
    res.status(201).json(item);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
