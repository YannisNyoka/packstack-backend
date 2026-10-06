import mongoose from 'mongoose';
import { tenantScopePlugin } from '../plugins/tenantScopePlugin.js';

const { Schema } = mongoose;

// One conversation per (tenantId, customerId), not per message - a salon
// and a customer have a single ongoing thread, not one per topic. Read
// state is conversation-level (staffUnread/customerUnread), not per
// message - simple enough for a two-party thread, no readBy[] array needed.
const conversationSchema = new Schema(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    // Denormalized so the inbox list never needs a second query per row -
    // same reasoning as Order-line snapshots elsewhere in this codebase.
    lastMessageAt: { type: Date, default: null },
    lastMessagePreview: { type: String, trim: true, maxlength: 200, default: '' },
    staffUnread: { type: Boolean, default: false },
    customerUnread: { type: Boolean, default: false },
  },
  { timestamps: true }
);

conversationSchema.plugin(tenantScopePlugin);
conversationSchema.index({ tenantId: 1, customerId: 1 }, { unique: true });
conversationSchema.index({ tenantId: 1, lastMessageAt: -1 });

export const Conversation = mongoose.models.Conversation || mongoose.model('Conversation', conversationSchema);
