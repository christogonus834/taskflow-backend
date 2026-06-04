/**
 * routes/comments.js — Supabase version
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');

const mapUser = (u) => u ? { id: u.id, firstName: u.first_name, lastName: u.last_name, avatarColor: u.avatar_color, avatarUrl: u.avatar_url } : null;

/* Card-level routes (mounted at /api/cards) */
const cardRouter = require('express').Router();

cardRouter.get('/:cardId/comments', auth, async (req, res) => {
  const { data } = await supabase.from('comments')
    .select('*, users(id,first_name,last_name,avatar_color,avatar_url)')
    .eq('card_id', req.params.cardId).order('created_at');
  res.json((data || []).map(c => ({ ...c, user: mapUser(c.users) })));
});

cardRouter.post('/:cardId/comments', auth, async (req, res) => {
  try {
    const { data: card } = await supabase.from('cards').select('board_id').eq('id', req.params.cardId).single();
    if (!card) return res.status(404).json({ error: 'Card not found' });
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'text required' });

    const { data: comment, error } = await supabase.from('comments')
      .insert({ card_id: req.params.cardId, user_id: req.user.id, text: text.trim() })
      .select('*, users(id,first_name,last_name,avatar_color,avatar_url)').single();
    if (error) throw error;

    await supabase.from('activity').insert({ board_id: card.board_id, card_id: req.params.cardId, user_id: req.user.id, action: 'commented', meta: { text: text.trim().slice(0, 80) } });
    const result = { ...comment, user: mapUser(comment.users) };
    req.app.get('io')?.to(`board:${card.board_id}`).emit('comment:created', result);
    res.status(201).json(result);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

cardRouter.get('/:cardId/checklists', auth, async (req, res) => {
  try {
    const { data: checklists } = await supabase.from('checklists').select('*').eq('card_id', req.params.cardId);
    const enriched = await Promise.all((checklists || []).map(async ch => {
      const { data: items } = await supabase.from('checklist_items').select('*').eq('checklist_id', ch.id).order('created_at');
      return { ...ch, items: items || [] };
    }));
    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

cardRouter.post('/:cardId/checklists', auth, async (req, res) => {
  try {
    const { title } = req.body;
    const { data: cl, error } = await supabase.from('checklists')
      .insert({ card_id: req.params.cardId, title: title || 'Checklist' }).select().single();
    if (error) throw error;
    res.status(201).json({ ...cl, items: [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* PATCH /api/comments/:id */
router.patch('/:id', auth, async (req, res) => {
  try {
    const { data: c } = await supabase.from('comments').select('*').eq('id', req.params.id).single();
    if (!c) return res.status(404).json({ error: 'Comment not found' });
    if (c.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    const { data: updated } = await supabase.from('comments').update({ text: req.body.text?.trim(), edited: true }).eq('id', c.id)
      .select('*, users(id,first_name,last_name,avatar_color,avatar_url)').single();
    res.json({ ...updated, user: mapUser(updated.users) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/comments/:id */
router.delete('/:id', auth, async (req, res) => {
  try {
    const { data: c } = await supabase.from('comments').select('user_id').eq('id', req.params.id).single();
    if (!c) return res.status(404).json({ error: 'Comment not found' });
    if (c.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Forbidden' });
    await supabase.from('comments').delete().eq('id', req.params.id);
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
module.exports.cardRouter = cardRouter;
