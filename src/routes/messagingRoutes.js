import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { requireAuth } from '../middleware/auth.js';
import * as messagingService from '../services/messagingService.js';

// No requireRole() - both owner and staff share customer-facing work, same
// precedent as customerRoutes.js.
const router = Router({ mergeParams: true });
router.use(requireAuth());

const sendMessageSchema = z.object({ body: z.string().trim().min(1).max(2000) });
const startConversationSchema = z.object({ customerId: z.string().min(1), body: z.string().trim().min(1).max(2000) });

router.get('/', async (req, res, next) => {
  try {
    res.json(await messagingService.listConversationsForStaff());
  } catch (err) {
    next(err);
  }
});

router.get('/unread-count', async (req, res, next) => {
  try {
    res.json({ count: await messagingService.getUnreadCountForStaff() });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/messages', async (req, res, next) => {
  try {
    res.json(await messagingService.getConversationForStaff(req.params.id));
  } catch (err) {
    next(err);
  }
});

router.post('/:id/messages', validate(sendMessageSchema), async (req, res, next) => {
  try {
    const result = await messagingService.sendMessageAsStaff({
      tenant: req.tenant,
      conversationId: req.params.id,
      body: req.body.body,
      staffUserId: req.auth.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/', validate(startConversationSchema), async (req, res, next) => {
  try {
    const result = await messagingService.sendMessageAsStaff({
      tenant: req.tenant,
      customerId: req.body.customerId,
      body: req.body.body,
      staffUserId: req.auth.userId,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
