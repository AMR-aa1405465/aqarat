import express from 'express';
import db from '../db/knex';
import { LocationSchema } from './validation';
import { managerAuth } from '../auth/middleware';
import multer from 'multer';
import path from 'path';
import sharp from 'sharp';
import fs from 'fs/promises';
const router = express.Router();
const storage = multer.diskStorage({
    destination: 'uploads/',
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({
    storage,
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit
    },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/') && file.mimetype !== 'image/svg+xml') {
            cb(null, true);
        }
        else if (file.mimetype === 'application/pdf') {
            cb(null, true);
        }
        else {
            cb(new Error('Only raster images and PDFs are allowed'));
        }
    }
});
// Public
router.get('/', async (req, res) => {
    const locations = await db('locations').select('*');
    res.json(locations);
});
router.get('/:id', async (req, res) => {
    const location = await db('locations').where({ id: req.params.id }).first();
    if (!location)
        return res.status(404).json({ error: 'Location not found' });
    res.json(location);
});
// Manager
router.post('/', managerAuth, async (req, res) => {
    try {
        const data = LocationSchema.parse(req.body);
        const [id] = await db('locations').insert(data).returning('id');
        res.status(201).json({ id: id.id || id });
    }
    catch (err) {
        console.error('Failed to create location:', err);
        res.status(500).json({ error: 'Failed to create location' });
    }
});
router.put('/:id', managerAuth, async (req, res) => {
    try {
        const data = LocationSchema.partial().parse(req.body);
        await db('locations').where({ id: req.params.id }).update(data);
        res.json({ success: true });
    }
    catch (err) {
        console.error('Failed to update location:', err);
        res.status(500).json({ error: 'Failed to update location' });
    }
});
router.delete('/:id', managerAuth, async (req, res) => {
    try {
        await db('locations').where({ id: req.params.id }).delete();
        res.json({ success: true });
    }
    catch (err) {
        console.error('Failed to delete location:', err);
        res.status(500).json({ error: 'Failed to delete location' });
    }
});
router.post('/:id/image', managerAuth, upload.single('image'), async (req, res) => {
    if (!req.file)
        return res.status(400).json({ error: 'No image or PDF uploaded' });
    const originalPath = req.file.path;
    const sanitizedFilename = `sanitized-${req.file.filename.split('.')[0]}.webp`;
    const sanitizedPath = path.join('uploads', sanitizedFilename);
    try {
        // Handle PDF files - keep as-is
        if (req.file.mimetype === 'application/pdf') {
            const finalFilename = `sanitized-${req.file.filename.split('.')[0]}.pdf`;
            const finalPath = path.join('uploads', finalFilename);
            await fs.mkdir('uploads', { recursive: true });
            await fs.rename(originalPath, finalPath);
            const fileUrl = `/uploads/${finalFilename}`;
            await db('locations').where({ id: req.params.id }).update({ image_url: fileUrl });
            return res.json({ image_url: fileUrl });
        }
        let imageBuffer = await fs.readFile(originalPath);
        // Re-encode to WebP (strips metadata, sanitizes) while preserving resolution
        // (Only downscale if extremely large to protect server resources.)
        // Keep enough resolution for zooming, but avoid massive files that load slowly.
        const MAX_DIMENSION = 6000;
        const MAX_INPUT_PIXELS = 80_000_000; // 80 megapixels
        await fs.mkdir('uploads', { recursive: true });
        let pipeline = sharp(imageBuffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate(); // auto-rotate based on EXIF
        const meta = await pipeline.metadata();
        const w = meta.width ?? 0;
        const h = meta.height ?? 0;
        const maxDim = Math.max(w, h);
        if (maxDim > MAX_DIMENSION) {
            pipeline = pipeline.resize({
                width: w >= h ? MAX_DIMENSION : undefined,
                height: h > w ? MAX_DIMENSION : undefined,
                fit: 'inside',
                withoutEnlargement: true,
            });
        }
        await pipeline
            .webp({
            quality: 85,
            effort: 4,
        })
            .toFile(sanitizedPath);
        // Delete the original uploaded file
        await fs.unlink(originalPath);
        const imageUrl = `/uploads/${sanitizedFilename}`;
        await db('locations').where({ id: req.params.id }).update({ image_url: imageUrl });
        res.json({ image_url: imageUrl });
    }
    catch (err) {
        console.error('File processing error:', err);
        // Cleanup if possible
        try {
            await fs.unlink(originalPath);
        }
        catch { }
        res.status(500).json({ error: 'Failed to process file' });
    }
});
export default router;
