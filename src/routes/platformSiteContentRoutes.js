import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import * as platformSiteContentService from '../services/platformSiteContentService.js';
import { ApiError } from '../lib/ApiError.js';

// Mounted under platformRoutes.js, after its requireSuperAdmin() gate - no
// auth middleware needed here directly, same convention as the plans routes
// it sits alongside.
const router = Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.getHeroContent());
  } catch (err) {
    next(err);
  }
});

const heroMediaTypeSchema = z.object({ heroMediaType: z.enum(['images', 'video']) });

router.patch('/hero-media-type', validate(heroMediaTypeSchema), async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.setHeroMediaType({ heroMediaType: req.body.heroMediaType }));
  } catch (err) {
    next(err);
  }
});

// Memory storage - same reasoning as tenantSettingsRoutes.js: the file only
// ever needs to exist as a Buffer long enough to hand off to Cloudinary,
// never written to this server's disk.
const uploadImageMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (!allowed.has(file.mimetype)) return cb(new Error('Only JPEG, PNG, WebP or GIF images are allowed'));
    cb(null, true);
  },
});

function uploadSingleImage(req, res, next) {
  uploadImageMiddleware.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(ApiError.badRequest('Image must be smaller than 5MB'));
    next(ApiError.badRequest(err.message || 'Invalid image upload'));
  });
}

router.post('/hero-images', uploadSingleImage, async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.uploadHeroImage({ file: req.file }));
  } catch (err) {
    next(err);
  }
});

const removeHeroImageSchema = z.object({ url: z.string().trim().min(1) });

router.delete('/hero-images', validate(removeHeroImageSchema), async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.removeHeroImage({ url: req.body.url }));
  } catch (err) {
    next(err);
  }
});

// Separate multer instance from uploadSingleImage above - a hero video needs
// a much larger size cap and a different mimetype allow-list.
const uploadVideoMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
    if (!allowed.has(file.mimetype)) return cb(new Error('Only MP4, WebM or MOV videos are allowed'));
    cb(null, true);
  },
});

function uploadSingleVideo(req, res, next) {
  uploadVideoMiddleware.single('video')(req, res, (err) => {
    if (!err) return next();
    if (err.code === 'LIMIT_FILE_SIZE') return next(ApiError.badRequest('Video must be smaller than 50MB'));
    next(ApiError.badRequest(err.message || 'Invalid video upload'));
  });
}

router.post('/hero-video', uploadSingleVideo, async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.uploadHeroVideo({ file: req.file }));
  } catch (err) {
    next(err);
  }
});

router.delete('/hero-video', async (req, res, next) => {
  try {
    res.json(await platformSiteContentService.removeHeroVideo());
  } catch (err) {
    next(err);
  }
});

export default router;
