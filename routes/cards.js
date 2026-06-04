/**
 * routes/cards.js — Supabase version, mounted at /api/columns
 */

const router   = require('express').Router();
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');

async function enrichCard(card) {
  const [{ data: members }, { data: labels }, { data: chkItems }, { count: commentCount }] = await Promise.all([
    supabase.from('card_members').select('users(id,first_name,last_name,avatar_color,avatar_url)').eq('card_id', card.id),
    supabase.from('card_labels').select('labels(*)').eq('card_id', card.id),
    supabase.from('checklist_items').select('done, checklists!inner(card_id)').eq('checklists.card_id', card.id),
    supabase.from('comments').select('*', { count: 'exact', head: true }).eq('card_id', card.id),
  ]);
  return {
    ...card,
    members: (members || []).map(m => m.users ? {
      id: m.users.id, firstName: m.users.first_name, lastName: m.users.last_name,
      avatarColor: m.users.avatar_color, avatarUrl: m.users.avatar_url,
    } : null).filter(Boolean),
    labels: (labels || []).map(l => l.labels).filter(Boolean),
    // Both naming conventions so board.js and card.js both work
    totalItems:            (chkItems || []).length,
    doneItems:             (chkItems || []).filter(i => i.done).length,
    checklistItemCount:    (chkItems || []).length,
    checklistItemDoneCount:(chkItems || []).filter(i => i.done).length,
    commentCount: commentCount || 0,
  };
}

/* GET /api/columns/:colId/cards */
router.get('/:colId/cards', auth, async (req, res) => {
  try {
    const { data: cards } = await supabase.from('cards').select('*').eq('column_id', req.params.colId).order('position');
    const enriched = await Promise.all((cards || []).map(enrichCard));
    res.json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/columns/:colId/cards */
router.post('/:colId/cards', auth, async (req, res) => {
  try {
    const { data: col } = await supabase.from('columns').select('*').eq('id', req.params.colId).single();
    if (!col) return res.status(404).json({ error: 'Column not found' });

    const { title, description, priority, dueDate } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });

    const { count } = await supabase.from('cards').select('*', { count: 'exact', head: true }).eq('column_id', col.id);
    const { data: card, error } = await supabase.from('cards').insert({
      column_id: col.id, board_id: col.board_id,
      title: title.trim(), description: description || '',
      priority: priority || 'medium', due_date: dueDate || null,
      position: count || 0,
    }).select().single();
    if (error) throw error;

    await supabase.from('card_members').insert({ card_id: card.id, user_id: req.user.id });
    await supabase.from('activity').insert({ board_id: col.board_id, card_id: card.id, user_id: req.user.id, action: 'created_card', meta: { title } });
    await supabase.from('boards').update({ updated_at: new Date().toISOString() }).eq('id', col.board_id);

    const enriched = await enrichCard(card);
    req.app.get('io')?.to(`board:${col.board_id}`).emit('card:created', enriched);
    res.status(201).json(enriched);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* POST /api/columns/:colId/cards/reorder */
router.post('/:colId/cards/reorder', auth, async (req, res) => {
  try {
    const { order } = req.body;
    if (!Array.isArray(order)) return res.status(400).json({ error: 'order must be an array' });
    const { data: col } = await supabase.from('columns').select('board_id').eq('id', req.params.colId).single();
    await Promise.all(order.map((cardId, i) => supabase.from('cards').update({ position: i }).eq('id', cardId)));
    req.app.get('io')?.to(`board:${col?.board_id}`).emit('cards:reordered', { colId: req.params.colId, order });
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
module.exports.enrichCard = enrichCard;
