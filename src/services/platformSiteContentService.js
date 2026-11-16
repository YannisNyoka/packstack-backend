import { PlatformSiteContent } from '../models/PlatformSiteContent.js';
import * as cloudinaryClient from '../lib/providers/cloudinaryClient.js';
import { isCloudinaryConfigured } from './mediaService.js';
import { ApiError } from '../lib/ApiError.js';
import { env } from '../config/env.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIMETYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const ALLOWED_VIDEO_MIMETYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

const MAX_HERO_IMAGES = 10;
// A carousel can technically run with fewer, but the whole point of this
// mode (vs. a single static image) is a smooth loop - below this it reads as
// a janky two-slide flicker rather than the swipe loop that was asked for.
const MIN_HERO_IMAGES_FOR_IMAGE_MODE = 5;

/**
 * There's only ever one of these - findOneAndUpdate with upsert instead of
 * findOne, so the very first call (before any superadmin has touched this
 * page) still returns a real document with the schema's defaults rather than
 * null, exactly like ThemeConfig's uniquePerTenant pattern but without a
 * tenant to scope it to.
 *
 * No logAudit() calls anywhere in this file, unlike most other service-layer
 * mutations: AuditLog is tenant-scoped infrastructure (tenantScopePlugin
 * requires a tenantId, populated from runWithTenant()'s ambient context -
 * see tenantContext.js), and this content genuinely has no tenant to bind
 * to. Plan management (platformRoutes.js) is the existing precedent for a
 * platform-wide, non-tenant resource with the same gap.
 */
async function getOrCreate() {
  return PlatformSiteContent.findOneAndUpdate({}, {}, { upsert: true, new: true, setDefaultsOnInsert: true });
}

export async function getHeroContent() {
  return getOrCreate();
}

export async function uploadHeroImage({ file }) {
  if (!isCloudinaryConfigured()) {
    throw ApiError.badRequest('Image uploads are not configured on this server (CLOUDINARY_* env vars missing)');
  }
  if (!file) throw ApiError.badRequest('No image file was uploaded');
  if (!ALLOWED_IMAGE_MIMETYPES.has(file.mimetype)) {
    throw ApiError.badRequest('Only JPEG, PNG, WebP or GIF images are allowed');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw ApiError.badRequest('Image must be smaller than 5MB');
  }

  const content = await getOrCreate();
  if (content.heroImageUrls.length >= MAX_HERO_IMAGES) {
    throw ApiError.badRequest(`You can have at most ${MAX_HERO_IMAGES} hero images - remove one before adding another`);
  }

  let result;
  try {
    result = await cloudinaryClient.uploadImage({
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      buffer: file.buffer,
      mimetype: file.mimetype,
      // Timestamped, unlike a tenant logo/banner's fixed publicId - these
      // accumulate (one per upload) rather than each upload replacing the
      // last, same reasoning as mediaService.uploadThemeVideo's hero videos.
      publicId: `packstack/platform/hero-image-${Date.now()}`,
    });
  } catch (err) {
    throw ApiError.badRequest(`Image upload failed: ${err.message}`);
  }

  content.heroImageUrls.push(result.secure_url);
  await content.save();
  return content;
}

export async function removeHeroImage({ url }) {
  const content = await getOrCreate();
  const before = content.heroImageUrls;
  content.heroImageUrls = before.filter((u) => u !== url);
  if (content.heroImageUrls.length === before.length) {
    throw ApiError.notFound('That image is not in the current hero carousel');
  }
  // Switching into image mode is gated on having enough images (see
  // setHeroMediaType below), but removing one below that floor must never
  // be blocked by the same rule - that would make a bad slide unremovable.
  // It just means the home page quietly falls back to its default hero
  // until the superadmin adds more, same as never having configured one.
  await content.save();
  return content;
}

export async function uploadHeroVideo({ file }) {
  if (!isCloudinaryConfigured()) {
    throw ApiError.badRequest('Video uploads are not configured on this server (CLOUDINARY_* env vars missing)');
  }
  if (!file) throw ApiError.badRequest('No video file was uploaded');
  if (!ALLOWED_VIDEO_MIMETYPES.has(file.mimetype)) {
    throw ApiError.badRequest('Only MP4, WebM or MOV videos are allowed');
  }
  if (file.size > MAX_VIDEO_BYTES) {
    throw ApiError.badRequest('Video must be smaller than 50MB');
  }

  let result;
  try {
    result = await cloudinaryClient.uploadVideo({
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      apiSecret: env.CLOUDINARY_API_SECRET,
      buffer: file.buffer,
      mimetype: file.mimetype,
      // Fixed publicId, unlike hero images above - there is only ever one
      // platform hero video, so re-uploading replaces it in place rather
      // than accumulating.
      publicId: 'packstack/platform/hero-video',
    });
  } catch (err) {
    throw ApiError.badRequest(`Video upload failed: ${err.message}`);
  }

  const content = await getOrCreate();
  content.heroVideoUrl = result.secure_url;
  await content.save();
  return content;
}

export async function removeHeroVideo() {
  const content = await getOrCreate();
  content.heroVideoUrl = null;
  await content.save();
  return content;
}

/**
 * Switching which mode actually renders on the live site - deliberately
 * separate from the uploads above so a superadmin can stage several images
 * (or a video) before committing to show them. Blocked, rather than
 * silently falling back, when the target mode doesn't have enough material
 * yet: an 'images' mode with 2 photos isn't the smooth loop this was built
 * for, and a 'video' mode with no video at all has nothing to show.
 */
export async function setHeroMediaType({ heroMediaType }) {
  const content = await getOrCreate();

  if (heroMediaType === 'images' && content.heroImageUrls.length < MIN_HERO_IMAGES_FOR_IMAGE_MODE) {
    throw ApiError.badRequest(
      `Add at least ${MIN_HERO_IMAGES_FOR_IMAGE_MODE} images before switching to the image carousel (currently ${content.heroImageUrls.length}).`
    );
  }
  if (heroMediaType === 'video' && !content.heroVideoUrl) {
    throw ApiError.badRequest('Upload a hero video before switching to video mode.');
  }

  content.heroMediaType = heroMediaType;
  await content.save();
  return content;
}
