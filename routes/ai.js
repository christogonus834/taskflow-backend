/**
 * routes/ai.js — Google Gemini AI proxy
 * Free tier: 15 requests/min, 1500/day — no credit card needed.
 */

const router = require('express').Router();
const { auth } = require('../middleware/auth');
const { GoogleGenerativeAI } = require('@google/generative-ai');

function getModel() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY not set in .env');
  const genAI = new GoogleGenerativeAI(key);
  return genAI.getGenerativeModel({
    model: 'gemini-2.0-flash',
    systemInstruction: 'You are a concise project management assistant. Reply in plain text only, no markdown, no bullet symbols.',
  });
}

async function aiCall(prompt) {
  const model  = getModel();
  console.log('[AI] calling Gemini with prompt:', prompt.slice(0, 80) + '...');
  try {
    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    console.log('[AI] response:', text.slice(0, 100));
    return text;
  } catch (err) {
    console.error('[AI] Gemini error:', err.message, err.status, JSON.stringify(err.errorDetails || {}));
    throw err;
  }
}

/* All AI routes require login */
router.use(auth);

/* POST /api/ai/suggest-description */
router.post('/suggest-description', async (req, res) => {
  try {
    const { title, column, board } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });
    const text = await aiCall(
      `Write a 2-sentence task description for "${title}" in the "${column || ''}" column of the "${board || ''}" board.`
    );
    res.json({ text });
  } catch (err) { console.error('[AI route error]', err.message); res.status(500).json({ error: err.message, details: err.errorDetails || null }); }
});

/* POST /api/ai/generate-checklist */
router.post('/generate-checklist', async (req, res) => {
  try {
    const { title, description } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });
    const raw = await aiCall(
      `Card: "${title}". Description: "${description || 'none'}". List 4-6 checklist items as a JSON array of strings. Return only the JSON array, nothing else.`
    );
    let items = [];
    try { items = JSON.parse(raw.replace(/```json|```/g, '').trim()); } catch {}
    res.json({ items });
  } catch (err) { console.error('[AI route error]', err.message); res.status(500).json({ error: err.message, details: err.errorDetails || null }); }
});

/* POST /api/ai/suggest-priority */
router.post('/suggest-priority', async (req, res) => {
  try {
    const { title, description } = req.body;
    if (!title) return res.status(400).json({ error: 'title required' });
    const text = await aiCall(
      `Based on this task: "${title}" / "${description || ''}". Reply with exactly one word only: high, medium, or low.`
    );
    const priority = ['high','medium','low'].find(p => text.toLowerCase().includes(p)) || 'medium';
    res.json({ priority });
  } catch (err) { console.error('[AI route error]', err.message); res.status(500).json({ error: err.message, details: err.errorDetails || null }); }
});

/* POST /api/ai/suggest-reply */
router.post('/suggest-reply', async (req, res) => {
  try {
    const { lastComment, cardTitle } = req.body;
    if (!lastComment) return res.status(400).json({ error: 'lastComment required' });
    const text = await aiCall(
      `Reply briefly and professionally to this comment on task "${cardTitle || ''}": "${lastComment}"`
    );
    res.json({ text });
  } catch (err) { console.error('[AI route error]', err.message); res.status(500).json({ error: err.message, details: err.errorDetails || null }); }
});

/* POST /api/ai/summarize-activity */
router.post('/summarize-activity', async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) return res.status(400).json({ error: 'items array required' });
    const text = await aiCall(
      `Summarise this board activity in 2-3 sentences, highlighting progress and blockers:\n${items.slice(0,20).map(a => a.description || a.action).join('\n')}`
    );
    res.json({ text });
  } catch (err) { console.error('[AI route error]', err.message); res.status(500).json({ error: err.message, details: err.errorDetails || null }); }
});

module.exports = router;