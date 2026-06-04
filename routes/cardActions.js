/**
 * routes/cardActions.js — Supabase version, mounted at /api/cards
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');
const { enrichCard } = require('./cards');

async function getCard(req, res) {
  const { data: card } = await supabase.from('cards').select('*').eq('id', req.params.cardId).single();
  if (!card) { res.status(404).json({ error: 'Card not found' }); return null; }
  return card;
}

/* GET /api/cards/:cardId */
router.get('/:cardId', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    res.json(await enrichCard(card));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* PATCH /api/cards/:cardId */
router.patch('/:cardId', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const fields = { title: 'title', description: 'description', priority: 'priority',
      dueDate: 'due_date', coverColor: 'cover_color', coverUrl: 'cover_url', columnId: 'column_id' };
    const updates = {};
    Object.entries(fields).forEach(([camel, snake]) => {
      if (req.body[camel] !== undefined) updates[snake] = req.body[camel];
    });
    const { data: updated, error } = await supabase.from('cards').update(updates).eq('id', card.id).select().single();
    if (error) throw error;

    await supabase.from('activity').insert({ board_id: card.board_id, card_id: card.id, user_id: req.user.id, action: 'updated_card', meta: { title: card.title } });
    const enriched = await enrichCard(updated);
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', enriched);
    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/cards/:cardId */
router.delete('/:cardId', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    await supabase.from('cards').delete().eq('id', card.id); // cascades handle related rows
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:deleted', { cardId: card.id, colId: card.column_id });
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/cards/:cardId/move */
router.post('/:cardId/move', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { columnId, position } = req.body;
    const { data: updated, error } = await supabase.from('cards')
      .update({ column_id: columnId, position: position ?? 0 }).eq('id', card.id).select().single();
    if (error) throw error;

    await supabase.from('activity').insert({ board_id: card.board_id, card_id: card.id, user_id: req.user.id, action: 'moved_card', meta: { fromCol: card.column_id, toCol: columnId, title: card.title } });
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:moved', { cardId: card.id, fromColId: card.column_id, toColId: columnId, position });
    res.json(await enrichCard(updated));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/cards/:cardId/members */
router.post('/:cardId/members', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { userId } = req.body;
    await supabase.from('card_members').upsert({ card_id: card.id, user_id: userId });
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(card));
    res.status(201).json({ cardId: card.id, userId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/cards/:cardId/members/:userId */
router.delete('/:cardId/members/:userId', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    await supabase.from('card_members').delete().eq('card_id', card.id).eq('user_id', req.params.userId);
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(card));
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/cards/:cardId/labels */
router.post('/:cardId/labels', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    await supabase.from('card_labels').upsert({ card_id: card.id, label_id: req.body.labelId });
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(card));
    res.status(201).json({ cardId: card.id, labelId: req.body.labelId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* DELETE /api/cards/:cardId/labels/:labelId */
router.delete('/:cardId/labels/:labelId', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    await supabase.from('card_labels').delete().eq('card_id', card.id).eq('label_id', req.params.labelId);
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(card));
    res.status(204).end();
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/cards/:cardId/activity */
router.get('/:cardId/activity', auth, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 30;
    const { data } = await supabase.from('activity')
      .select('*, users(first_name,last_name,avatar_color,avatar_url)')
      .eq('card_id', req.params.cardId).order('created_at', { ascending: false }).limit(limit);
    res.json((data || []).map(a => ({
      ...a, user: a.users ? { firstName: a.users.first_name, lastName: a.users.last_name,
        avatarColor: a.users.avatar_color, avatarUrl: a.users.avatar_url } : null,
    })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* GET /api/cards/:cardId/attachments */
router.get('/:cardId/attachments', auth, async (req, res) => {
  const { data } = await supabase.from('attachments').select('*').eq('card_id', req.params.cardId);
  res.json(data || []);
});

/* POST /api/cards/:cardId/attachments */
router.post('/:cardId/attachments', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { name, url, type } = req.body;
    const { data: att, error } = await supabase.from('attachments')
      .insert({ card_id: card.id, user_id: req.user.id, name: name || 'Attachment', url: url || '', type: type || 'link' })
      .select().single();
    if (error) throw error;
    res.status(201).json(att);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;

/* ── Archive / unarchive ──────────────────────────── */
router.post('/:cardId/archive', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { data, error } = await supabase.from('cards')
      .update({ archived: true }).eq('id', card.id).select().single();
    if (error) throw error;
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(data));
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/:cardId/unarchive', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { data, error } = await supabase.from('cards')
      .update({ archived: false }).eq('id', card.id).select().single();
    if (error) throw error;
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:updated', await enrichCard(data));
    res.json(data);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Duplicate ────────────────────────────────────── */
router.post('/:cardId/duplicate', auth, async (req, res) => {
  try {
    const card = await getCard(req, res); if (!card) return;
    const { count } = await supabase.from('cards')
      .select('*', { count: 'exact', head: true }).eq('column_id', card.column_id);

    const { data: newCard, error } = await supabase.from('cards').insert({
      column_id: card.column_id, board_id: card.board_id,
      title: card.title + ' (copy)', description: card.description,
      priority: card.priority, due_date: card.due_date,
      position: (count || 0) + 1,
    }).select().single();
    if (error) throw error;

    // Copy labels
    const { data: labels } = await supabase.from('card_labels').select('label_id').eq('card_id', card.id);
    if (labels?.length) {
      await supabase.from('card_labels').insert(labels.map(l => ({ card_id: newCard.id, label_id: l.label_id })));
    }

    const enriched = await enrichCard(newCard);
    req.app.get('io')?.to(`board:${card.board_id}`).emit('card:created', enriched);
    res.status(201).json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});
