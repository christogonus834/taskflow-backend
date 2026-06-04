/**
 * middleware/auth.js — Supabase version
 */

const jwt      = require('jsonwebtoken');
const supabase = require('../supabase');

const SECRET = process.env.JWT_SECRET || 'taskflow-dev-secret-change-in-prod';

const safeUser = (u) => u ? {
  id: u.id, firstName: u.first_name, lastName: u.last_name,
  email: u.email, role: u.role, avatarColor: u.avatar_color,
  avatarUrl: u.avatar_url, bio: u.bio, createdAt: u.created_at,
} : null;

async function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token  = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'No token provided' });

  try {
    const payload = jwt.verify(token, SECRET);
    const { data: user } = await supabase.from('users').select('*').eq('id', payload.id).single();
    if (!user) return res.status(401).json({ error: 'User not found' });
    req.user  = safeUser(user);
    req.rawUser = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

async function boardAccess(req, res, next) {
  const boardId = req.params.boardId || req.params.id;
  const { data: board } = await supabase.from('boards').select('*').eq('id', boardId).single();
  if (!board) return res.status(404).json({ error: 'Board not found' });

  const { data: member } = await supabase
    .from('board_members').select('role').eq('board_id', boardId).eq('user_id', req.user.id).single();

  if (!member && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Not a board member' });

  req.board     = board;
  req.boardRole = member?.role || 'admin';
  next();
}

module.exports = { auth, adminOnly, boardAccess, SECRET, safeUser };
