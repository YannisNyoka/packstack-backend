import { Router } from 'express';
import { rateLimitPublicByIp } from '../middleware/rateLimit.js';
import * as platformSiteContentService from '../services/platformSiteContentService.js';

// Unauthenticated, not tenant-resolved - the marketing site (packstack.co.za,
// a separate origin with no tenant context) needs this to render whatever
// hero media the superadmin has configured. Same reasoning and mount
// convention as publicPlansRoutes.js.
const router = Router();

router.use(rateLimitPublicByIp);

router.get('/', async (req, res, next) => {
  try {
    const content = await platformSiteContentService.getHeroContent();
    res.json({
      heroMediaType: content.heroMediaType,
      heroImageUrls: content.heroImageUrls,
      heroVideoUrl: content.heroVideoUrl,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
