/**
 * socket.js — Socket.IO event handlers (Supabase version)
 */

const jwt      = require('jsonwebtoken');
const supabase = require('./supabase');
const { SECRET } = require('./middleware/auth');

module.exports = function (io) {
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token'));
    try {
      const payload = jwt.verify(token, SECRET);
      const { data: user } = await supabase.from('users').select('id,first_name,last_name').eq('id', payload.id).single();
      if (!user) return next(new Error('User not found'));
      socket.userId   = user.id;
      socket.userName = `${user.first_name} ${user.last_name}`;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`[WS] connected: ${socket.userId}`);
    socket.join(`user:${socket.userId}`);

    socket.on('board:join',  (boardId) => { socket.join(`board:${boardId}`);  });
    socket.on('board:leave', (boardId) => { socket.leave(`board:${boardId}`); });

    socket.on('card:typing', ({ cardId, boardId }) => {
      socket.to(`board:${boardId}`).emit('card:typing', {
        cardId, userId: socket.userId, name: socket.userName,
      });
    });

    socket.on('disconnect', () => {
      console.log(`[WS] disconnected: ${socket.userId}`);
    });
  });
};
