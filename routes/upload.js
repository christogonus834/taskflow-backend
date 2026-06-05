/**
 * routes/upload.js — File upload via Supabase Storage
 * Files are stored in the 'attachments' bucket and linked to cards.
 */

const router   = require('express').Router();
const multer   = require('multer');
const supabase = require('../supabase');
const { auth } = require('../middleware/auth');

// Store files in memory buffer (max 10MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    // Allow images, PDFs, docs, spreadsheets, zips
    const allowed = [
      'image/jpeg','image/png','image/gif','image/webp','image/svg+xml',
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain','text/csv',
      'application/zip','application/x-zip-compressed',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not allowed`));
    }
  },
});

/* POST /api/upload/card/:cardId */
router.post('/card/:cardId', auth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file provided' });

    const card = await supabase.from('cards').select('id,board_id').eq('id', req.params.cardId).single();
    if (!card.data) return res.status(404).json({ error: 'Card not found' });

    // Build a unique file path: cardId/timestamp_filename
    const ext      = req.file.originalname.split('.').pop();
    const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path     = `${req.params.cardId}/${Date.now()}_${safeName}`;

    // Upload to Supabase Storage
    const { error: uploadError } = await supabase.storage
      .from('attachments')
      .upload(path, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });

    if (uploadError) {
      console.error('[upload] storage error:', uploadError);
      throw uploadError;
    }

    // Get public URL
    const { data: publicUrlData } = supabase.storage
      .from('attachments')
      .getPublicUrl(path);
    const publicUrl = publicUrlData.publicUrl;

    // Save attachment record in DB
    const { data: attachment, error: dbError } = await supabase
      .from('attachments')
      .insert({
        card_id:  req.params.cardId,
        user_id:  req.user.id,
        name:     req.file.originalname,
        url:      publicUrl,
        type:     req.file.mimetype,
        size:     req.file.size,
        path,
      })
      .select().single();

    if (dbError) throw dbError;

    res.status(201).json({
      id:        attachment.id,
      name:      attachment.name,
      url:       publicUrl,
      type:      attachment.type,
      size:      attachment.size,
      createdAt: attachment.created_at,
    });

  } catch (err) {
    console.error('[upload error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

/* DELETE /api/upload/attachment/:id */
router.delete('/attachment/:id', auth, async (req, res) => {
  try {
    const { data: att } = await supabase
      .from('attachments').select('*').eq('id', req.params.id).single();
    if (!att) return res.status(404).json({ error: 'Attachment not found' });
    if (att.user_id !== req.user.id && req.user.role !== 'admin')
      return res.status(403).json({ error: 'Forbidden' });

    // Delete from storage
    if (att.path) {
      await supabase.storage.from('attachments').remove([att.path]);
    }

    // Delete DB record
    await supabase.from('attachments').delete().eq('id', att.id);
    res.status(204).end();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;