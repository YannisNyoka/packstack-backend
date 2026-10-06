import mongoose from 'mongoose';
import { tenantScopePlugin } from '../plugins/tenantScopePlugin.js';

const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    senderType: { type: String, enum: ['staff', 'customer'], required: true },
    // Snapshotted at send time - a later name change on the User/Customer
    // doc shouldn't rewrite who a past message looks like it came from.
    senderName: { type: String, required: true, trim: true, maxlength: 200 },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

messageSchema.plugin(tenantScopePlugin);
messageSchema.index({ tenantId: 1, conversationId: 1, createdAt: 1 });

export const Message = mongoose.models.Message || mongoose.model('Message', messageSchema);
