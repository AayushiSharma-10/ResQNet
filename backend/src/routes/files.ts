import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { saveUploadedFile } from '../services/storage.js';
import { writeAudit } from '../services/audit.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'application/pdf'];
    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Unsupported file type.'));
    }
    cb(null, true);
  },
});

const router = Router();

router.post('/upload', requireAuth, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file provided.' });
    const incidentId = typeof req.body?.incidentId === 'string' ? req.body.incidentId : null;
    const fileInfo = await saveUploadedFile(req.file);
    const uploadRecord = await prisma.fileUpload.create({
      data: {
        filename: fileInfo.filename,
        originalName: fileInfo.originalName,
        mimeType: fileInfo.mimeType,
        sizeBytes: fileInfo.size,
        storageKey: fileInfo.path,
        uploadedById: req.user!.id,
        incidentId,
      },
    });
    await writeAudit({ userId: req.user!.id, action: 'FILE_UPLOAD', entityType: 'FileUpload', entityId: uploadRecord.id });
    res.status(201).json({ upload: uploadRecord });
  } catch (error) {
    res.status(400).json({ message: error instanceof Error ? error.message : 'Upload failed.' });
  }
});

router.get('/:id', requireAuth, async (req, res) => {
  const fileId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const record = await prisma.fileUpload.findUnique({ where: { id: fileId } });
  if (!record) return res.status(404).json({ message: 'File not found.' });
  const absolute = path.resolve(record.storageKey);
  if (!fs.existsSync(absolute)) return res.status(404).json({ message: 'File missing on disk.' });
  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${record.originalName}"`);
  fs.createReadStream(absolute).pipe(res);
});

export default router;
