import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Singleton (one document, no tenantScopePlugin - this is the PackStack
 * marketing site's own home hero, not anything per-tenant) controlling what
 * packstack.co.za's home page hero renders: either a looping, swiping
 * carousel of images, or a single short background video. Mirrors the shape
 * of ThemeConfig's heroMediaType/heroVideoUrls (see that model's own
 * comment), just for the platform's own site instead of a tenant's booking
 * page, and with multiple images instead of a single banner since there's no
 * separate "banner" field here to fall back to.
 */
const platformSiteContentSchema = new Schema(
  {
    heroMediaType: { type: String, enum: ['images', 'video'], default: 'images' },
    heroImageUrls: { type: [String], default: [] },
    heroVideoUrl: { type: String, default: null },
  },
  { timestamps: true }
);

export const PlatformSiteContent =
  mongoose.models.PlatformSiteContent || mongoose.model('PlatformSiteContent', platformSiteContentSchema);
